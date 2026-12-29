# Shwi Profile Page Design Override (`pages/profile.md`)

> Page-specific specification extending `design-system/shwi/MASTER.md` for `/profile` (`ui/src/pages/profile/Profile.tsx`, `Profile.css`, and `ui/src/pages/profile/components/EditProfileModal.tsx`).

---

## 1. Layout, Tabs & Responsive Breakpoints

- **Shell**: `.profile-app-wrapper` (`theme-dark` | `theme-light` + `getThemeStyles(isDarkTheme)`), rendering `Header` (`activeNav="profile"`), optional top-right toast, `<main className="profile-main-container">`, conditional `EditProfileModal`, and `MobileNav` (`activeNav="profile"`).
- **Container & Tab Routing**: `max-width: var(--container-max, 1340px)`, `padding: 5.25rem 1.25rem 5.5rem` (`>= 1280px`: `2rem` horizontal padding). Active tab (`overview` default, `workouts`, `metrics`, `settings`) syncs to URL query `?tab=workouts|metrics|settings` (`overview` omits param).
- **Profile Hero Card (`section.profile-hero-card`)**: `188px` cover wallpaper banner (hover/delete/upload controls styled in dark glass `rgba(15, 16, 20, 0.72)` + `blur(8px)`) overlapped by `-52px` `112×112` avatar + camera trigger, identity/role/verified pill/bio, `"Edit Profile"` CTA, and 3-column clickable stats strip.
- **Exact Responsive Breakpoints**:
  - `@media (min-width: 1024px)`: Overview `.profile-grid-layout` expands `1fr → 2fr 1fr`.
  - `@media (min-width: 900px)`: Settings `.profile-settings-grid` expands `1fr → 1fr 1fr` (`.profile-settings-full` spans 2 columns).
  - `@media (min-width: 768px)`: `.profile-avatar-row` switches column → row; `.profile-user-info` sets `padding-top: 3.75rem`.
  - `@media (min-width: 640px)`: `.profile-name-row` col → row; `.profile-metrics-4grid` 2 → 4 cols; `.profile-pb-grid` 1 → 2 cols; `.profile-modal-content` padding `1.5rem → 2rem`; `.profile-modal-grid` 1 → 2 cols (`.profile-grid-full` spans 2).
  - `@media (min-width: 560px)`: `.profile-modal-media-grid` 1 → 2 cols.
  - `@media (max-width: 520px)`: `.profile-nutrition-macros-row` stacks 3 → 1 col.
  - `@media (min-width: 480px)`: `.profile-settings-row-2` 1 → 2 cols. `@media (max-width: 480px)`: compacts card paddings and stacks `.profile-workout-stats`.

---

## 2. Tab Content, Media Upload & Realtime Biometrics

| Tab / Modal | Primary Components & Visualizations | Stores / API / Persistence |
| :--- | :--- | :--- |
| `overview` | Left: Body Metrics (4 KPI tiles + monochrome BMI spectrum bar), Today's Nutrition + 3 macro tiles, Active Goals progress bars. Right: Top 4 PRs, Athlete Specs `<dl>` (11 items incl. live RHR & BMR). | `useAuthStore`, `useNutritionStore`, `useWorkoutStore`, `useRealtimeBiometricsStore`, `useUiPrefsStore.profileSavedRhr` |
| `workouts` | 4 summary KPI tiles, paginated completed sessions list (15 initial, `+20` via `fetchMoreCompletedWorkouts`, row click navigates to `/workouts` at that session's week/day), full PR grid (up to 6 lifts). | `useWorkoutStore` (`completedWorkouts`, pagination), cross-tab `workout:sync` |
| `metrics` | Recharts `AreaChart` (`height={280}`, target `ReferenceLine`, `WeightChartTooltip`) + 9-tile Biometrics grid. | `user.weightHistory`, `user.metrics`, `useRealtimeBiometricsStore.retainStreams(user.id)` |
| `settings` | Account Security `<dl>`, Preferences (Theme + Language segmented groups), `QuickTargetsCard`, `ChangePasswordCard`, full-width Security Actions (Reset Password logs out → `/forgotpassword`; Logout). | `useThemeStore`, `LanguageContext`, `userService`, `authService`, `offlineMutationQueue` |
| `EditProfileModal` | 5 sections: Photos (Cloudinary upload/delete), Identity, Body Metrics, Fitness Goals, Nutrition Targets (with `"Reset Auto"`). | Cloudinary (`jpeg/png/webp/gif/avif`, max `5 MB`, transformed `avatar` 320², `wallpaper` 1600w `f_auto/q_auto`), optimistic save w/ rollback & offline queue |

- **Live Heart Rate / RHR Sync**: `useRealtimeBiometricsStore.retainStreams(user.id)` shares ref-counted Firebase RTDB listeners with `HeartRateCard` on `/dashboard`, while manual saved RHR writes to `shwi_ui_prefs_v1` and syncs across tabs (`biometrics:rhr-sync`).

---

## 3. Tokens, Discipline & Typography

- **95/5 Neutral Discipline**: Surfaces rely cleanly on `--bg-card-solid`, `--bg-elevated`, `--border-color`, `--text-main`, and `--text-muted` with neutral monochrome cards and BMI spectrum.
- **Primary Accent Usage (`--primary`)**: Reserved for active tab underline, primary action buttons, BMI spectrum marker dot, goal progress bar fills (`opacity: 0.85`), weight `AreaChart` stroke/gradient fill, and `:focus-visible` outlines.
- **Error & Danger**: `--accent-rose` / `--danger` restricted strictly to inline validation messages, `role="alert"` banners, and destructive hover states.
- **Typography**:
  - `--font-display` 800 on `.profile-display-name` (`clamp(1.5rem, 2.2vw, 1.85rem)`), stat/metric values (`1.6rem` / `1.4rem`), uppercase panel/modal titles (`1.15rem` / `1.35rem`), and avatar monogram fallback (`2rem`).
  - `font-variant-numeric: tabular-nums` enforced across hero stats, metric values, goal subtexts, macros, PR weights, `<dd>` telemetry rows, workout session stats, chart tooltip, bio counter (`x/255`), and pagination count.

---

## 4. Accessibility, Motion & Skeletons

- **WAI-ARIA Tablist (`Profile.tsx`)**: Implements `role="tablist"`, `role="tab"` (`aria-selected`, `aria-controls`, roving `tabIndex`), keyboard arrows (`ArrowLeft`, `ArrowRight`, `Home`, `End` moving focus), and `role="tabpanel"` (`aria-labelledby`).
- **Controls, Inputs & Dialogs**:
  - Segmented controls use `role="group"` + `aria-pressed`; hidden file inputs (`.sr-only`) expose visible focus via `:focus-within`.
  - Toast uses `role="alert"` (error) or `role="status"` + `aria-live="polite"`.
  - `EditProfileModal` implements `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, focuses `nameInputRef` on open, restores trigger focus on close, closes on `Escape` (when not uploading), validates onBlur + submit with `aria-invalid`/`aria-describedby`, and focuses a clickable `role="alert"` error summary on failed submit.
- **Motion**: `Profile.css` suppresses cover hover zoom (`scale(1.015)`), button lifts, and tab/progress/row transitions under `@media (prefers-reduced-motion: reduce)`.
- **Skeletons (`ui/src/components/ui/skeleton/ProfileSkeletons.tsx`)**:
  - `ProfilePageSkeleton({ tab })` mirrors `ProfileHeroSkeleton` (`188px` cover, `-52px` `112px` avatar, 3 stats) + `ProfileTabsSkeleton` + active tab skeleton (`Overview` [`1.35fr 1fr` at `1024px` — note live view uses `2fr 1fr`], `Workouts`, `Metrics` [`280px` chart + 8 tiles], `Settings` [2-col at `900px`]).
  - Inline `ProfileWorkoutsListSkeleton`, `ProfilePrListSkeleton`, and KPI `<Skeleton>` chips display while completed workouts load.
