# Shwi Auth Pages Design Override (`pages/auth.md`)

> Page-specific specification extending `design-system/shwi/MASTER.md` for unauthenticated split-screen flows (`/login`, `/register`, `/forgotpassword`, `/reset-password`) implemented in `ui/src/pages/login/`, `register/`, `forgotpassword/`, `resetpassword/`, and `ui/src/components/ui/modal/OtpVerificationModal.tsx`.

---

## 1. Split-Screen Layout & Breakpoints

- **Always-Dark Auth Shell**: Wrapped in `PublicRoute` (authenticated sessions automatically redirect to `/dashboard`). Uses the always-dark split `.login-wrapper` (`min-height: 100vh`, `#0a0a0c` canvas—intentionally excluded from Light Mode switching) with floating `LanguageToggle` (`position: absolute; top: 24px; right: 24px; zIndex: 20`).
- **Left Editorial Panel (`LeftLoginBox`)**:
  - `< 1024px`: hidden (`display: none`); mobile compact `ShwiIcon` appears above the form inside `.right-panel`.
  - `@media (min-width: 1024px)`: `display: flex; width: 50%` — desaturated gym backdrop (`brightness(0.45)`) + diagonal gradient overlay, brand `ShwiIcon`, `Zap` quote badge, 3-line display headline (`clamp(2.5rem, 5vw, 4rem)`), description, and 3-column `StatsBox`.
  - `@media (min-width: 1280px)`: expands `.left-panel` width to `60%`.
- **Right Form Panel (`.right-panel` + `Login.css`)**: Flex `1`, centered `.form-wrapper` (`max-width: 28rem`), `padding: 2rem` (`>= 640px`: `padding: 3rem` and `.login-wrapper { overflow: hidden }`).
- **OTP Modal (`OtpVerificationModal.css`)**: `.otp-card` (`width: 90%; max-width: 440px`); at `@media (max-width: 420px)`, padding compacts (`1.75rem 1.25rem`) and 6-digit boxes shrink from `48×56px` (`1.5rem`) to `40×48px` (`1.25rem`).

---

## 2. Route Matrix & Auth Flows

| Route | Component | Fields & Key Flow Behavior | Social / Modal |
| :--- | :--- | :--- | :--- |
| `/login` | `Login.tsx` | Email, Password (show/hide toggle + forgot-password link), `rememberMe` `Checkbox`. Unverified account errors (`err.requireVerification`) open email verification OTP modal. | Google & Apple `SocialButton` + `OtpVerificationModal` (`email`) |
| `/register` | `Register.tsx` | Name, Email, Password (`>= 6` chars), `rememberMe` `Checkbox`. Opens verification OTP modal on `res.requireOtp`. | Google & Apple `SocialButton` + `OtpVerificationModal` (`email`) |
| `/forgotpassword` | `ForgotPassword.tsx` | Email submission dispatches 6-digit reset OTP; opens 2-step `OtpVerificationModal` (`otp` → `new_password` → `resetPasswordOtp`). | Google & Apple `SocialButton` + 2-step `OtpVerificationModal` (`reset`) |
| `/reset-password` | `ResetPassword.tsx` | Reads & immediately strips `?email=&otp=\|token=` from browser URL; falls back to visible Email + OTP inputs if missing; New Password + Confirm Password; auto-redirects after reset (`800ms` Dashboard or `1500ms` Login). | No Social buttons; no modal |

- **OAuth & Persistence (`SocialButton`, `authService.ts`, `useAuthStore`)**:
  - Google (`@react-oauth/google` `useGoogleLogin`) sends `accessToken` to `POST /api/auth/google`; Apple dynamically loads `appleid.auth.js` popup with `state`/`nonce` and sends `identityToken` to `POST /api/auth/apple` (both validate configured client IDs and honor `rememberMe`).
  - JWT (`shwi_auth_token`) persists in `localStorage` (`rememberMe=true`) or `sessionStorage` (`rememberMe=false`); user profile caches in `sessionStorage['shwi_auth_user']`; logout clears all storage and runs `runAllStoreResets()` + cross-tab `auth:logout`.
- **OTP Verification (`OtpVerificationModal.tsx`)**: Keyed by `${email}:${purpose}`; 6 single-digit numeric inputs supporting auto-advance, Backspace step-back, 6-digit paste, `autoComplete="one-time-code"`, and 60s resend cooldown.

---

## 3. Tokens, Typography & Harmonization Guardrails

- **Static Dark Palette (`theme.colors` in `ui/src/config/theme.ts`)**: `#0a0a0c` background, `#131418` cards, `#0e0f12` inputs, `#262730` / `#60626e` borders, `#f4f4f6` primary text, `#9b9da6` muted text, `#52a8d8` accent (`#7cc2e8` hover, `#071926` `--on-primary`).
- **Typography**: `--font-display` 800 for `Title` (`2.4rem` forms; `clamp(2.5rem, 5vw, 4rem)` hero), `700` uppercase `1.05rem` `SubmitButton`, `2rem` `StatsBox` values, `0.8rem` `.quote-text`; `--font-body` for `0.8rem` uppercase labels and `0.95rem` inputs; `monospace` `1.5rem` 700 on `.otp-digit-input`. (`tabular-nums` should be added when refactoring `.otp-countdown` / `StatsBox`.)
- **Existing Exception Guardrails (Avoid Repeating)**: Legacy auth stylesheets still contain a few un-tokenized colors (`#38bdf8` on `LeftLoginBox` line 2 & `.auth-success-banner`, `#ef4444` on `.auth-error-banner`, warm `rgba(249,115,22,0.18)` tint in `.left-panel-overlay`). New auth styles should reference `theme.colors` or dark semantic tokens from `MASTER.md`.

---

## 4. Accessibility, Motion & Skeletons

- **Implemented Semantics**:
  - Error/success banners use `role="alert"` and `role="status"`; `Checkbox` uses `<button role="checkbox" aria-checked aria-labelledby>` with `:focus-visible`; password toggle, `LanguageToggle`, and modal close use explicit `aria-label`; `ShwiIcon` supports `role="button"`, `tabIndex={0}`, `Enter`/`Space`.
  - `OtpVerificationModal` uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, `aria-label="1 / 6"`..`"6 / 6"` on OTP digits, saves/restores previous focus, closes on `Escape`, and focuses the password input on step 2.
- **Known A11y / Motion Gaps (Address on Touch)**: Form inputs inside auth pages currently lack `aria-invalid`/`aria-describedby`; `OtpVerificationModal` lacks a Tab focus trap; `SubmitButton` / `SocialButton` / password eye toggles need explicit `:focus-visible` outlines and a `prefers-reduced-motion` guard on `SubmitButton` hover transforms (only `OtpVerificationModal.css` currently disables `otpFadeIn` under reduced motion).
- **Skeleton (`AuthSplitPageSkeleton` in `ui/src/components/ui/skeleton/PublicPageSkeletons.tsx`)**: Mirrors `#0a0a0c` split widths (`1024px` `50%`, `1280px` `60%`), `< 1024px` mobile brand icon, `640px` padding, `28rem` form width, and per-route `variant` (`login | register | forgot-password | reset-password`) fields/social rows using `tone="dark"` shimmer.
