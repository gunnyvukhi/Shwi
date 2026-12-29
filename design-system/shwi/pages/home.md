# Shwi Home Page Design Specification (`pages/home.md`)

> Page-specific specification extending `design-system/shwi/MASTER.md` for `/` (`ui/src/pages/home/Home.tsx` and `ui/src/pages/home/Home.css`). Combines Nixtio-inspired architectural framing, frosted-glass floating action dock, editorial bento storytelling, and a non-duplicate monumental dark footer over `MASTER.md` tokens.

---

## 1. Visual Direction: Architectural Gym Editorial

- **Tone**: Quiet, disciplined private strength studio editorial. Raw steel, matte iron, smoked oak, and neutral charcoal paired with crisp tabular telemetry and generous structural breathing room.
- **Section Architecture**:
  1. **Fixed Minimal Navbar (`.home-nav`)**: Uses a 3-column grid on desktop (`>= 1024px`) so links (`#training`, `#nutrition`, `#tracking`) never collide with `LanguageToggle`, Light/Dark theme switch, or Guest auth / Dashboard buttons; highlights active section (`is-active`, `aria-current="location"`) via passive scroll-spy + brief card spotlight on jump, and renders the mobile drawer (`#home-mobile-nav`) as a sibling outside `<header>` (preventing `backdrop-filter` fixed containing-block collapse) with `Escape`/breakpoint cleanup and body scroll lock.
  2. **Elevated Rounded Hero Stage (`.home-hero-stage`)**: Rounded (`clamp(1.125rem, 1.75vw, 1.75rem)`), slightly elevated container (`max-width: min(100%, 1520px)`, `min-height: clamp(520px, calc(100svh - var(--header-height) - clamp(2rem, 4.5vh, 4rem)), 820px)`) with viewport-adaptive outer margins so the hero photography scales smoothly across phones, laptops, and `1920×1080` screens while keeping inner `.home-hero-content` strictly centered at `var(--container-max, 1340px)` with directional obsidian scrim (`>= 7:1` white text contrast), frosted telemetry badge, uppercase `Barlow Condensed` display headline (`line-height >= 1.16`), and frosted-glass floating action dock.
  3. **Seamless Editorial Statement + 12-Col Training Bento (`#training`)**: Borderless continuous vertical flow from hero into asymmetric editorial statement and `1.2fr / 1fr` Bento pairing interactive `HomeSessionSheet` (Bench/Squat tabs, clickable sets, Epley 1RM) with weekly split, 15-muscle bars, and `16/10` iron photography (`editorial-plates.jpg`).
  4. **Seamless Dual Fuel & Recovery Showcase (`#nutrition`, `#tracking`)**: Symmetrical 2-column bento pairing today's macro intake + monochrome food timeline with a morning studio recovery banner (`editorial-recovery.jpg`, borderlessly melting into body) and 2×2 tabular biometrics readout grid.
  5. **Unified Engineering Panel (`.home-strip-panel`)**: Single rounded panel on the continuous canvas (zero harsh section bands or vertical hairline dividers) highlighting offline queueing, BroadcastChannel + SSE cross-device sync, and contrast-checked theming/i18n.
  6. **Rounded-Top Obsidian Dark Footer (`<footer className="home-footer">`)**: Borderless continuous transition into a softly rounded-top (`clamp(1.25rem, 2.5vw, 2.25rem)`) `#0b0c10` closing canvas containing closing headline, local-first/SSE operational status, CTA, 3 non-duplicate columns, centered SVG `SHWI` wordmark, and copyright/scope line.
- **Zero Header Duplication in Footer**: Footer never repeats `#training` / `#nutrition` / `#tracking` header anchor links, never duplicates `LanguageToggle`, and never duplicates the navbar theme toggle.

---

## 2. Explicit Anti-AI-Slop & Integrity Constraints

1. **Bespoke Photography Only**: Use local static imports (`ui/src/assets/home/hero-gym-floor.jpg`, `editorial-plates.jpg`, `editorial-recovery.jpg`) with zero stock URLs (`pravatar`, external CDNs) and zero embedded text/watermarks inside images.
2. **Zero Glow Orbs / Gradient Headline Text**: No blurred neon blobs or gradient text-fills; overlays serve readability scrims only.
3. **Zero Fabricated Metrics or Dead Links**: Keep all quantitative statements strictly verified (`880` exercises, `15` muscle groups, `141` foods) and link only to real routes in `PATHS` (`DASHBOARD`, `WORKOUTS`, `WORKOUT_SESSION`, `NUTRITION`, `PROFILE`, `FORGOTPASSWORD`).
4. **Zero `recharts` Bundle Weight on `/`**: Render compact domain visuals cleanly in semantic HTML/CSS and lightweight inline `<svg>`.

---

## 3. Dual-Theme Contrast, Accessibility & Responsive Parity

- **Hero & Footer Dark Scrims**: Always render `#f4f4f6` foreground text over `#0b0c10` / dark scrims inside both Light Mode and Dark Mode so photography overlays and the obsidian footer preserve `>= 7:1` contrast regardless of page theme.
- **Sticky Navigation Clearance**: `.home-anchor-target` (`#training`, `#nutrition`, `#tracking`) enforces `scroll-margin-top: calc(var(--header-height, 4rem) + 1.5rem)`.
- **Semantic Interactive Controls**: Exercise switcher (`role="tablist"`, `role="tab"`, `aria-selected`), clickable set rows (`<button type="button" aria-pressed>`), live volume/1RM readout (`aria-live="polite"`), mobile drawer (`aria-expanded`, `aria-controls`, `Escape` dismiss), and `aria-hidden="true"` on decorative icons/SVGs/wordmarks.
- **GPU-Composited Editorial Motion Choreography (`useHomeReveal.ts`)**: Native browser scrolling stays 100% untouched (zero JS scroll listeners, zero per-frame `rAF` throttling loops). A single one-shot `IntersectionObserver` sets `data-reveal-state="visible"` -> `"settled"` (releasing `will-change`), while hardware-composited CSS transitions (`--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)`, `transform` + `opacity` only) drive the above-the-fold Hero choreography (`data-hero-ready="true"`: subtle photo settle `1.06 -> 1`, rule `scaleX`, masked headline line wipe with Vietnamese diacritic headroom, floating dock slide), varied Bento reveals (`fade-up`, `slide-right`, `card`, `media`, `wordmark`), `scaleX` bar expansions, `pathLength="100"` SVG sparkline stroke-draw, subtle card hover image settles, and arrow micro-nudges. Respects `prefers-reduced-motion: reduce` by rendering the final readable state immediately without transitions.
- **Focus & Motion**: `:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }` on all interactive controls and `@media (prefers-reduced-motion: reduce)` suppressing transitions and revealing all `[data-reveal]` elements immediately.
- **Typography & Vietnamese Clearance**: Canonical immutable `'Barlow Condensed'` display headings (`>= 1.16` hero `line-height`, `>= 1.24` section headings, `0.14em` stacked-line gap) paired with `'Barlow'` body copy so stacked Vietnamese diacritics never collide across lines.
- **Responsive Breakpoints & Seamless Elevated Hero Rhythm**: Rounded, elevated hero stage (`max-width: min(100%, 1520px)`) with viewport-adaptive outer margins and height paired with a centered `var(--container-max, 1340px)` inner grid across all sections (`1.25rem` horizontal gutters, `2rem` at `>= 1280px`), zero harsh section dividers (`border-top`/`border-bottom`), locked photographic aspect ratios (`16/10` plates card, `16/6.5` recovery banner), and disciplined text measure (`38ch–56ch`).
- **Route Skeleton Fallback**: Uses `HomePageSkeleton` (`ui/src/components/ui/skeleton/PublicPageSkeletons.tsx`) to mirror the minimal top bar, elevated rounded hero stage, editorial statement, and initial bento layout while the lazy chunk loads.
