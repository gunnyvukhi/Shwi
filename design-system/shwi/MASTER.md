# Shwi Design System (`MASTER.md`)

> Source of truth for Shwi's dual-theme athletic workout & biometrics web application (`ui/src/config/theme.ts` and `ui/src/styles/global.css`).

---

## 1. Visual Identity & Principles

- **Product Domain**: High-energy athletic training, workout planning, live session logging, nutrition tracking, and biometric recovery tracking.
- **Dual-Theme Philosophy**:
  - **Dark Mode** (`theme.dark`, default): Deep neutral carbon/charcoal aesthetic inspired by **Linear, Whoop, Hevy Dark, and Vercel Geist**. Uses a 4-tier neutral surface ladder (`#0a0a0c` canvas → `#131418` card → `#191a20` elevated → `#20222a` hover, plus `#0e0f12` sunken input wells) with zero navy/blue cast, subtle specular top-rim shadows, `≥ 3:1` neutral input borders (`#60626e`), calmed sky accent (`#52a8d8`), and dark foreground tokens (`--on-primary`, `--on-emerald`, `--on-rose`) so action buttons pass WCAG 2.1 AA.
  - **Light Mode** (`theme.light`): Clean neutral zinc-gray canvas (`#ededf0`) so solid pure-white cards (`#ffffff`) lift effortlessly off the page without an icy blue cast, supported by neutral elevated wells (`#f4f4f6`), crisp hairline + WCAG 3:1 interactive borders (`#838590`), neutral shadows, and calmed athletic accents (`--primary: #1d6f96`) meeting WCAG 2.1 AA contrast (`≥ 4.5:1`).
- **90/10 Accent Discipline**:
  - Restrict `--primary` / `--primary-tint` strictly to genuine primary CTAs, active navigation indicators, focused inputs, and key active selections—never paint large container cards, repeated day/pill tags, default exercise badges, or hover outlines blue.
- **Auth Pages**: `Login`, `Register`, `ForgotPassword`, `ResetPassword`, and `OtpVerificationModal` intentionally stay on the always-dark split-screen palette (`theme.colors`) harmonized with the neutral carbon dark system (`#0a0a0c` / `#0e0f12` / `#131418` / `#60626e` / `#9b9da6` / `#52a8d8` / `#071926`).

---

## 2. Typography & Spacing Scale

### Typography (Immutable Canonical Fonts)
- **Display / Metrics / Headings**: `'Barlow Condensed', system-ui, sans-serif` (`--font-display`, weights `600`, `700`, `800`) — NEVER replace
- **Body / UI Controls**: `'Barlow', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` (`--font-body`, weights `400`, `500`, `600`, `700`) — NEVER replace
- **Numeric Tabular Alignment**: Use `font-variant-numeric: tabular-nums` on timers, clocks, set counts, calorie counters, percentages, and live workout progress metrics.

### 4/8px Spacing Scale (`ui/src/styles/global.css`)
- `--space-1`: `0.25rem` (4px)
- `--space-2`: `0.5rem` (8px)
- `--space-3`: `0.75rem` (12px)
- `--space-4`: `1rem` (16px)
- `--space-5`: `1.25rem` (20px)
- `--space-6`: `1.5rem` (24px)
- `--space-8`: `2rem` (32px)
- `--space-10`: `2.5rem` (40px)
- `--space-12`: `3rem` (48px)
- `--space-16`: `4rem` (64px)

### Layout, Radii & Motion
- **Shell Tokens (`global.css`)**: `--header-height: 4rem`, `--container-max: 1340px`, `--page-top-offset: 5.25rem`, `--page-bottom-offset: 5.5rem` (`.app-wrapper` renders a `28px × 28px` subtle dot pattern via `--bg-dot-pattern` and reduces bottom padding to `var(--space-10)` at `>= 768px`).
- **Radii**: `--radius-sm` (`0.5rem`), `--radius-md` (`0.75rem`), `--radius-lg` (`1rem`), `--radius-xl` (`1.25rem`), `--radius-pill` (`9999px`)
- **Transitions**: `--transition-fast` (`150ms cubic-bezier(0.4, 0, 0.2, 1)`), `--transition-base` (`220ms cubic-bezier(0.4, 0, 0.2, 1)`)
- **Reduced Motion**: `global.css` sets `animation-duration: 0.01ms !important`, `animation-iteration-count: 1 !important`, `transition-duration: 0.01ms !important`, `scroll-behavior: auto !important` under `@media (prefers-reduced-motion: reduce)` — honored everywhere except intentional live ECG sweeps on `HeartRateCard`.

---

## 3. Dual-Theme Surface Ladder & Elevation

Never stack `--bg-card` directly on another `--bg-card` without stepping into `--bg-elevated` or `--bg-depth-1` in either Light or Dark Mode; use `--bg-input` for sunken text inputs, search bars, and telemetry tracks.

| Semantic Token | Purpose | Dark Mode | Light Mode |
| :--- | :--- | :--- | :--- |
| `--bg-main` | Page canvas (Level 0) | `#0a0a0c` | `#ededf0` |
| `--bg-input` | Sunken input, search box & telemetry well | `#0e0f12` | `#ffffff` |
| `--bg-section-alt` | Alternating landing section bands | `#0f1014` | `#e4e4e7` |
| `--bg-card` | Primary card surface (Level 1) | `rgba(19, 20, 24, 0.90)` | `#ffffff` |
| `--bg-card-solid` | Opaque card, modal, dropdown surface | `#131418` | `#ffffff` |
| `--bg-elevated` | Nested wells, rows & mini-cards inside cards (Level 2) | `#191a20` | `#f4f4f6` |
| `--bg-depth-1` | Subtle chips, pill bases, secondary wells | `#17181d` | `#ececef` |
| `--bg-hover` | Interactive hover surface | `#20222a` | `#e4e4e8` |
| `--track-bg` | Progress bars, spectrum tracks, inactive chart bars | `#262730` | `#d8d8de` |
| `--nav-bg` | Fixed top/bottom navigation chrome | `rgba(10, 10, 12, 0.90)` | `rgba(255, 255, 255, 0.94)` |
| `--bg-dot-pattern` | Subtle background dot grid on `.app-wrapper` | `rgba(255, 255, 255, 0.03)` | `rgba(24, 24, 27, 0.05)` |

### Borders & Shadows
- **Structural borders (`--border-color`)**: `#262730` (dark) / `#d2d3d9` (light)
- **Interactive input/button borders (`--border-strong`)**: `#60626e` (dark — `3.17:1` vs `#0e0f12`, `3.04:1` vs `#131418`) / `#838590` (light — `3.67:1` vs `#ffffff`)
- **Subtle hairlines (`--border-subtle`)**: `rgba(255, 255, 255, 0.08)` (dark) / `rgba(24, 24, 27, 0.08)` (light)
- **Shadows**:
  - Dark `--card-shadow`: `inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 8px 24px -10px rgba(0, 0, 0, 0.55)`
  - Light `--card-shadow`: `0 1px 2px rgba(0, 0, 0, 0.05), 0 6px 18px -4px rgba(0, 0, 0, 0.06), 0 0 0 1px rgba(0, 0, 0, 0.03)`
  - Light `--card-shadow-hover`: `0 4px 10px -2px rgba(0, 0, 0, 0.08), 0 14px 26px -6px rgba(0, 0, 0, 0.10)`
  - Light `--popover-shadow`: `0 18px 42px -10px rgba(0, 0, 0, 0.16), 0 4px 12px -4px rgba(0, 0, 0, 0.07), 0 0 0 1px rgba(0, 0, 0, 0.07)`
  - `--nav-shadow`: `0 1px 0 rgba(255, 255, 255, 0.04), 0 8px 24px -8px rgba(0, 0, 0, 0.55)` (dark) / `0 1px 3px rgba(0, 0, 0, 0.06), 0 6px 16px -4px rgba(0, 0, 0, 0.04)` (light)
  - `--modal-backdrop`: `rgba(9, 9, 11, 0.45)` (light) / `rgba(0, 0, 0, 0.72)` (dark)

---

## 4. Text & Semantic Accent Matrix (WCAG AA Verified)

All text, interactive foreground, and accent tokens maintain `≥ 4.5:1` contrast in both Dark Mode (`#131418` cards / `#191a20` elevated wells) and Light Mode (`#ffffff` cards / tinted badges):

| Role | Dark Mode (WCAG Contrast) | Light Mode | Light Contrast vs `#ffffff` / Tint |
| :--- | :--- | :--- | :--- |
| `--text-main` | `#f4f4f6` (`16.76:1` vs `#131418`) | `#111216` | `18.72:1` (vs card) / `16.02:1` (vs canvas) |
| `--text-muted` | `#9b9da6` (`6.81:1` vs `#131418`) | `#52545e` | `7.53:1` (vs card) / `6.45:1` (vs canvas) |
| `--primary` | `#52a8d8` (`6.97:1` vs `#131418`) | `#1d6f96` | `5.58:1` (vs card) / `5.07:1` (vs tint) |
| `--primary-hover` | `#7cc2e8` | `#165778` | `7.87:1` (white text on hover CTA) |
| `--on-primary` | `#071926` (`6.76:1` vs `#52a8d8`) | `#ffffff` | `5.58:1` (vs `#1d6f96`) |
| `--accent-emerald` | `#34d399` | `#047857` | `5.48:1` (vs card) / `4.63:1` (vs tint) |
| `--on-emerald` | `#042f2e` (`7.53:1` vs `#34d399`) | `#ffffff` | `5.48:1` (vs `#047857`) |
| `--accent-rose` / `--danger` | `#fb7185` | `#be123c` | `6.29:1` (vs card) / `5.20:1` (vs tint) |
| `--on-rose` | `#3b0714` (`6.36:1` vs `#fb7185`) | `#ffffff` | `6.29:1` (vs `#be123c`) |
| `--accent-indigo` | `#939dff` (`5.89:1` vs 12% tint/`#191a20`) | `#4f46e5` | `6.29:1` (vs card) / `5.35:1` (vs tint) |
| `--accent-amber` | `#fbbf24` | `#a84908` | `5.80:1` (vs card) / `5.02:1` (vs tint) |
| `--accent-orange` | `#fb923c` | `#b93c0c` | `5.65:1` (vs card) / `4.88:1` (vs tint) |

---

## 5. Charts, Body Heatmaps & Interactive Rules

1. **Charts (Recharts & SVG)**:
   - Bind grids, axes, cursors, and bars to `--chart-grid`, `--chart-axis`, `--chart-bar-inactive`, `--chart-bar-primary`, `--chart-bar-secondary`, and `--chart-cursor-fill` (also maintain `--grid-line` / `--chart-text` aliases; never introduce un-tokenized colors in new chart code).
   - Chart tooltips and popovers must use `--bg-card-solid`, `--border-color`, and `--popover-shadow`.
2. **Muscle Heatmaps (`ui/src/components/ui/other/FullBodyMuscles/FullBodyMuscles.css`)**:
   - **Dark Mode**: Resting/normal muscle fills (`.status-normal`) use `#262730` with `#3f414d` stroke over `var(--bg-elevated, #191a20)` controls; `.status-active` uses `rgba(82, 168, 216, 0.24)` + `#52a8d8` stroke; `.status-optimal` uses `rgba(82, 168, 216, 0.54)` + `#7cc2e8` stroke; `.status-weak` uses `rgba(251, 113, 133, 0.26)` + `#fb7185` stroke.
   - **Light Mode**: Avoid pale pastel fills or glowing neon shadows; `.status-normal` uses `#d4d6de` + `#9498a6` stroke; `.status-active` uses `rgba(29, 111, 150, 0.20)` + `#1d6f96` stroke; `.status-optimal` uses `rgba(29, 111, 150, 0.48)` + `#165778` stroke; `.status-weak` uses `rgba(190, 18, 60, 0.22)` + `#be123c` stroke.
3. **Accessibility**:
   - Visible keyboard focus ring via `:where(a, button, input, select, textarea, summary, [role="button"], [tabindex]):focus-visible { outline: 2px solid var(--primary, #52a8d8); outline-offset: 2px; }`.
   - Never rely on color alone for status (pair icons/labels alongside rose/emerald/sky/amber indicators).
   - Never hardcode `#0f172a` text inside primary buttons—always use `var(--on-primary)`.

---

## 6. Application Shell, Theme Sync, Error Recovery & Skeletons

- **Authenticated Header (`ui/src/components/layout/Header.tsx` + `Header.css`)**:
  - Fixed top bar (`z-index: 100`, `height: var(--header-height, 4rem)`, `var(--nav-bg)` with `backdrop-filter: blur(12px)`, `var(--nav-shadow)`), inner container `max-width: 1340px` (`2rem` horizontal padding at `>= 1280px`).
  - Desktop nav (`<nav aria-label="Main navigation">`) is revealed at `>= 768px` with 4 primary routes (`Dashboard`, `Workouts`, `Nutrition`, `Profile`), active link using `aria-current="page"` and `.active-primary` 2px `--primary` underline.
  - Utility rail renders offline/pending/syncing status badge (`role="status" aria-live="polite" aria-atomic="true"`, compact text hidden `< 640px`), `LanguageToggle`, theme button (`aria-label="Toggle theme"`), and avatar trigger (`aria-haspopup="menu" aria-expanded`) opening a `role="menu"` dropdown (`Escape` & outside-click close).
- **Mobile Bottom Nav (`ui/src/components/layout/MobileNav.tsx` + `MobileNav.css`)**:
  - Fixed bottom (`z-index: 99`, `var(--nav-bg)` + `backdrop-filter: blur(16px)`, `env(safe-area-inset-bottom)`), hidden at `@media (min-width: 768px)`. `<nav aria-label="Mobile navigation">` with 4 buttons (`min-width: 4rem`, `min-height: 2.75rem`, `aria-current="page"`, `--primary` + `--primary-tint` + `--primary-border` active state).
- **Cross-Route Workout Banner (`ui/src/components/ui/other/WorkoutSessionBanner/FloatingWorkoutResumeBox.tsx`)**:
  - Mounted by `ProtectedRoute` on all authenticated routes except `/workout-session` whenever an active workout session exists (`z-index: 9500`, desktop bottom-right card, mobile full-width bar above `MobileNav`).
- **Theme Persistence (`ui/src/store/useThemeStore.ts`)**:
  - Stores preference in `localStorage['shwi_theme']` (defaults dark `true`), eagerly writes `document.documentElement.dataset.theme` (`'dark' | 'light'`) and `style.colorScheme`, while authenticated/home wrappers also inject `theme-dark` / `theme-light` + `style={getThemeStyles(isDarkTheme)}`.
- **Route Error Recovery & 404 (`ui/src/components/ui/error/`, `ui/src/utils/chunkLoadRecovery.ts`, `ui/src/routes/index.tsx`)**:
  - `installVitePreloadErrorHandler()` (`main.tsx`) and `lazyWithChunkRecovery()` intercept `vite:preloadError` and stale chunk/CSS preload failures using `tryRecoverFromStaleChunk()` (15s reload cooldown in `sessionStorage['shwi_chunk_reload_at']`).
  - `RouteErrorBoundary` renders on `.app-wrapper` (`max-width: 30rem`, `role="alert" aria-live="assertive"`) switching between stale-chunk update mode (`--accent-amber-*`) and generic crash mode (`--accent-rose-*`), truncated error details (`<= 180` chars), Reload (`--primary`/`--on-primary`) and Home (`--bg-elevated`/`--border-strong`) actions.
  - `NotFoundPage` renders a centered `404` card (`max-width: 27rem`) displaying `--primary` `404` numeral and authenticated Dashboard + Home links (or guest Home link).
- **Skeleton System (`ui/src/components/ui/skeleton/`)**:
  - `Skeleton` primitive (`variant`: `'text' | 'rect' | 'circle' | 'pill'`, `tone`: `'default' | 'subtle' | 'dark'`, `aria-hidden="true"`) + `SkeletonText`, with `1.55s` shimmer animation and `.shwi-content-enter` (`180ms`), both disabled under `prefers-reduced-motion: reduce`.
  - `AppChromeSkeleton.tsx` provides `HeaderSkeleton`, `MobileNavSkeleton` (hidden `>= 768px`), and `AppShellSkeleton` (`aria-busy="true"`, variants `'dashboard' | 'workouts' | 'nutrition' | 'profile' | 'session'`, narrowing to `980px` for `session`). `PageSkeletons.tsx` re-exports all per-page/component skeletons.

---

## 7. Page Specifications Index

Use `MASTER.md` alongside the matching page specification under `design-system/shwi/pages/`:

| Page | Route(s) | Specification |
| :--- | :--- | :--- |
| Home Landing | `/` | [pages/home.md](./pages/home.md) |
| Dashboard | `/dashboard` | [pages/dashboard.md](./pages/dashboard.md) |
| Workouts Planner | `/workouts` | [pages/workouts.md](./pages/workouts.md) |
| Live Workout Session | `/workout-session` | [pages/workout-session.md](./pages/workout-session.md) |
| Nutrition | `/nutrition` | [pages/nutrition.md](./pages/nutrition.md) |
| Profile & Settings | `/profile` | [pages/profile.md](./pages/profile.md) |
| Authentication | `/login`, `/register`, `/forgotpassword`, `/reset-password` | [pages/auth.md](./pages/auth.md) |
