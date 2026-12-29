# Shwi

Shwi is a fitness, workout planning, nutrition tracking, and health metrics web application built with React 19, TypeScript, and a Flask REST API backed by MySQL 8.0 and Firebase Realtime Database.

## Tech Stack

- **Frontend (`ui/`)**: React 19, TypeScript, Vite 8 (`@rolldown/plugin-babel` + `babel-plugin-react-compiler`), React Router 7, Zustand 5, Recharts 3, Lucide React, `@cloudinary/url-gen`, `@react-oauth/google`.
- **Styling**: Custom CSS stylesheets driven by semantic tokens in `ui/src/styles/global.css`, `ui/src/config/theme.ts`, and `design-system/shwi/MASTER.md` (no Bootstrap or Tailwind CSS).
- **Backend (`api/`)**: Python, Flask 3, Flask-SQLAlchemy, Flask-CORS, PyMySQL, PyJWT, Cloudinary SDK, Firebase Admin SDK.
- **Data Stores**: MySQL 8.0 (required for backend startup — no SQLite fallback), plus Firebase Realtime Database for live heart-rate streaming.

## Core Capabilities

- **Single-Request Bootstrap, Skeletons & Chunk Recovery**: Authenticated routes hydrate user profile, movement summary, weekly schedule, workout plans, completed workouts, and 7-day nutrition logs in one call (`GET /api/user/bootstrap`). Route-level code splitting pairs with page-specific skeletons (`DashboardSkeletons`, `WorkoutsSkeletons`, `WorkoutSessionSkeletons`, `NutritionSkeletons`, `ProfileSkeletons`, `PublicPageSkeletons`, `AppChromeSkeleton`), `RouteErrorBoundary`, `NotFoundPage`, and stale Vite chunk/CSS preload recovery (`chunkLoadRecovery.ts`).
- **Editorial Landing, Workout Planner & Live Session**: Architectural landing page (`/`), multi-day split planner (`/workouts`) with 15-group muscle volume analysis across 880 seeded exercises (`api/data/exercises.json`), and a dedicated `/workout-session` timer with set logging, adjustable rest timer chime, and persistent `FloatingWorkoutResumeBox` across authenticated routes.
- **Nutrition & Macro Estimation**: Track meals across slots (`breakfast`, `lunch`, `dinner`, `snack`), search 141 bilingual Vietnamese/English catalog items (`api/data/foods.json`) via ARIA combobox, auto-estimate macros by grams or servings, inspect `DailySummaryCard` calorie/macro rings alongside monochrome `MealTimelineCard` logs and 7-day trends, and switch between Mifflin–St Jeor auto targets and custom macro goals.
- **Body Metrics, Profile & Security**: Track 6-month weight curves with forward-fill interpolation, 20:00–20:00 UTC sleep cycles, 4-lift 1RM progression (`Bench Press`, `Squat`, `Deadlift`, `Lat Pulldown`), and estimated calorie burn. Includes Cloudinary avatar/cover uploads with magic-byte validation and owner-scoped deletion, OTP attempt lockouts, `token_version` revocation on password changes, and per-IP rate limiting.
- **Three-Layer Data Synchronization**:
  - **Optimistic Storage + Offline Queue**: UI mutations apply immediately to `localStorage`/`sessionStorage`; transient network failures queue in `offlineMutationQueue` and replay on reconnect.
  - **Same-Browser Cross-Tab Sync**: `BroadcastChannel` (`shwi_realtime_sync_v1`) with `localStorage` fallback propagates nutrition, workout, profile, RHR, and logout state across tabs.
  - **Cross-Device Server-Sent Events (SSE)**: `GET /api/user/events` pushes per-user mutation notifications (`seq`, `domain`, `action`, `date`) with `X-Shwi-Client-Id` self-echo filtering and `Last-Event-ID` / `since` missed-event replay; Firebase RTDB streams live heart rate and resting heart rate directly to `HeartRateCard` and `Profile`.
- **Auth & Localization**: Email/password JWT auth (7-day expiry), 6-digit SMTP email OTP verification and password reset, Google/Apple OAuth, Dark/Light themes, and English (`en`) / Vietnamese (`vi`) localization.

## Project Structure

```text
Shwi/
├── .github/workflows/ci.yml           # CI pipeline (UI lint/build + API MySQL tests)
├── api/
│   ├── data/
│   │   ├── exercises.json             # 880-exercise catalog dataset
│   │   └── foods.json                 # 141-item bilingual Vietnamese/English food dataset
│   ├── routes/
│   │   ├── auth.py                    # /api/auth/* routes (login, register, OTP, OAuth, password)
│   │   └── user/
│   │       ├── __init__.py            # Registers /api/user sub-blueprints
│   │       ├── body.py                # Body composition & monthly weight logs
│   │       ├── core.py                # /me, /bootstrap, /events (SSE stream)
│   │       ├── heart_rate.py          # Heart rate & RHR writes to Firebase RTDB
│   │       ├── meal.py                # Meal CRUD, food search, macro estimator
│   │       ├── profile.py             # Profile, macro targets, Cloudinary media upload/delete
│   │       ├── sleep.py               # Sleep logs (20:00-20:00 UTC window)
│   │       ├── steps.py               # Hourly interval step logs
│   │       └── workout.py             # Workout plans, schedule materialization, logs, exercises
│   ├── test/                          # 74 unittest cases across 7 test modules + MySQL test helper
│   ├── utils/                         # Auth tokens, datetime, metrics, nutrition, profile, rate limit, SSE, workout
│   ├── app.py                         # Flask app factory, schema checks & dev server entrypoint
│   ├── config.py                      # Environment & MySQL/Cloudinary/Firebase configuration loader
│   ├── email_service.py               # SMTP OTP email sender
│   ├── firebase_service.py            # Firebase RTDB read/write integration
│   ├── mock_data.py                   # Entropy-backed randomized realistic athlete & log generator
│   ├── models.py                      # SQLAlchemy ORM models
│   ├── seed.py                        # Demo user + randomized mock data CLI (--seed, --keep-profile, ...)
│   ├── seed_exercises.py              # Standalone exercise catalog seeder
│   ├── check_db.py / reset_db.py      # MySQL health inspection and wipe/recreate CLI (--seed)
│   ├── Dockerfile
│   ├── requirements.txt
│   └── .env.example
├── design-system/
│   └── shwi/
│       ├── MASTER.md                  # Global dual-theme tokens, surface ladder, typography, shell & skeletons
│       └── pages/                     # Per-page specs (home, dashboard, workouts, workout-session, nutrition, profile, auth)
├── ui/
│   ├── src/
│   │   ├── assets/home/               # Static local editorial gym photography for Home
│   │   ├── components/
│   │   │   ├── layout/                # Header, MobileNav
│   │   │   └── ui/                    # Cards, charts, FullBodyMuscles, WorkoutPlanner, modals, errors, skeletons
│   │   ├── config/theme.ts            # Dark & Light CSS variable definitions
│   │   ├── context/                   # Language context & provider
│   │   ├── data/                      # Local fallback exercise & typography assets
│   │   ├── i18n/translations.ts       # English & Vietnamese string tables
│   │   ├── pages/                     # Home, Login, Register, ForgotPassword, ResetPassword, Dashboard, Workouts, WorkoutSession, Nutrition, Profile
│   │   ├── routes/                    # React Router config, lazy page loaders & ProtectedRoute
│   │   ├── services/                  # REST clients, bootstrap prefetch, offline queue, crossTabSync, SSE & RTDB
│   │   ├── store/                     # Zustand stores (auth, nutrition, workout, workoutSession, biometrics, uiPrefs, theme, syncQueue, resetRegistry)
│   │   ├── styles/global.css          # Base reset, typography, spacing scale, unified scrollbars & focus/motion rules
│   │   ├── types/                     # TypeScript domain contracts
│   │   └── utils/                     # Calculators, converters, storage helpers, chunkLoadRecovery, DatePicker, sound/time/date
│   ├── Dockerfile
│   ├── index.html
│   ├── nginx.conf
│   ├── package.json
│   ├── vite.config.ts
│   └── .env.example
├── docker-compose.yml
├── DB_PASSWORD.txt.example
└── README.md
```

## Local Development

### Option 1: Run Services Directly

1. **Backend (`api/`)**:

   ```bash
   cd api
   python -m venv .venv
   ```

   Activate the virtual environment:

   - Windows PowerShell: `.\.venv\Scripts\Activate.ps1`
   - macOS / Linux: `source .venv/bin/activate`

   Install dependencies, configure environment, seed sample data, and start Flask:

   ```bash
   pip install -r requirements.txt
   cp .env.example .env
   python seed.py
   python app.py
   ```

   - Flask listens on `http://localhost:5000` (`threaded=True` for concurrent HTTP and SSE requests).
   - MySQL 8.0 must be running and reachable with the credentials in `api/.env`; if MySQL does not respond, `app.py` aborts startup with a connection error rather than falling back to SQLite.
   - `python seed.py` populates the exercise catalog if needed and creates/updates the verified demo account (`testuser@shwigym.com` / `Password123@`) with a **newly randomized athlete dataset on every run** (body trajectory, active/secondary split plans, progressive 1RM logs, steps, 20:00–20:00 UTC sleep logs, HR/RHR, and 7-day meals). Useful flags:
     - `--seed <INT>`: reproduce an exact dataset from a specific integer seed
     - `--keep-profile`: preserve existing `UserInfo` profile fields and goals while randomizing logs
     - `--no-realtime`: skip Firebase RTDB writes
     - `--email`, `--password`, `--name`: customize demo account credentials/name
   - Other CLI utilities:
     - `python seed_exercises.py`: seed only `exercises` from `api/data/exercises.json` (or `--from-url`)
     - `python reset_db.py`: drop all MySQL tables and recreate them from `models.py` (pass `--seed` to re-seed immediately afterward)
     - `python check_db.py`: inspect existing MySQL tables and schema status

2. **Frontend (`ui/`)**:

   ```bash
   cd ui
   npm install
   cp .env.example .env
   npm run dev
   ```

   Vite serves the application at `http://localhost:5173`.

### Option 2: Docker Compose

1. Create required secret and environment files:

   ```bash
   cp DB_PASSWORD.txt.example DB_PASSWORD.txt
   cp api/.env.example api/.env
   cp ui/.env.example ui/.env
   ```

   Set a root password in `DB_PASSWORD.txt` and matching `MYSQL_PASSWORD` (plus `SECRET_KEY` / Cloudinary / OAuth keys) in `api/.env`. `docker-compose.yml` mounts `DB_PASSWORD.txt` as the `/run/secrets/DB_PASSWORD` secret and overrides `MYSQL_HOST=db` for the `api` container.

2. Build and start containers:

   ```bash
   docker compose up --build -d
   ```

   Services listen on:
   - UI (Nginx): `http://localhost` (`index.html` served `no-cache` so chunk-load recovery fetches fresh hashes; `/assets/` cached `immutable`)
   - API (Flask): `http://localhost:5000/api`
   - MySQL 8.0: `127.0.0.1:3306` (`shwi_db`)

   Useful container commands:

   ```bash
   docker compose exec api python reset_db.py --seed
   docker compose exec api python seed.py
   docker compose logs -f
   docker compose down
   ```

## Environment Variables

### Backend (`api/.env`)

| Variable | Default | Notes |
| :--- | :--- | :--- |
| `SECRET_KEY` | dev fallback in `config.py` | Required in production for signing 7-day HS256 JWT tokens |
| `DEBUG` / `ENV_NAME` | `True` / `DEV` | App runtime mode flags |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DB`, `MYSQL_TEST_DB`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_PASSWORD_FILE` | `localhost`, `3306`, `shwi_db`, `shwi_db_test`, `root`, empty | MySQL connection settings (`MYSQL_PASSWORD_FILE` reads `/run/secrets/DB_PASSWORD` in Docker; tests use `MYSQL_TEST_DB`) |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost,http://127.0.0.1` | Comma-separated allowed browser origins |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` | `smtp.gmail.com`, `587`, empty | SMTP credentials for 6-digit email verification & reset OTPs |
| `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID` | empty | OAuth token audience verification |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER`, `CLOUDINARY_UPLOAD_PRESET`, `CLOUDINARY_URL` | `CLOUDINARY_FOLDER=shwi/users`, others empty | Required for `POST /api/user/upload-media` and `DELETE /api/user/media/<type>` (no local image storage) |
| `FIREBASE_DATABASE_URL`, `FIREBASE_CREDENTIALS_PATH` | RTDB URL in `config.py`, `firebase-key.json` | Firebase Realtime Database sync for heart rate & resting heart rate |

### Frontend (`ui/.env`)

| Variable | Default | Notes |
| :--- | :--- | :--- |
| `VITE_API_URL` | `http://localhost:5000/api` | Base URL for REST requests and `/user/events` SSE stream |
| `VITE_GOOGLE_CLIENT_ID` | empty (`your_google_client_id_here.apps.googleusercontent.com` in `.env.example`) | Google Cloud OAuth 2.0 Web Client ID |
| `VITE_APPLE_CLIENT_ID` | empty (`your_apple_client_id_here` in `.env.example`) | Sign in with Apple Services ID |
| `VITE_FIREBASE_DATABASE_URL` | RTDB URL in `firebaseRealtime.ts` | Client `EventSource` target for live heart rate (`heart_rate.json`, `resting_heart_rate.json`) |

## API Reference

Protected routes require `Authorization: Bearer <token>`. Write requests from the web app include `X-Shwi-Client-Id` so the originating tab/device skips redundant SSE refetches.

### Health & Authentication

| Method | Path | Description | Auth |
| :--- | :--- | :--- | :---: |
| `GET` | `/api/health` | Service health status (`Shwi Gym API`) | No |
| `POST` | `/api/auth/register` | Register account and dispatch 6-digit email OTP | No |
| `POST` | `/api/auth/verify-email-otp` | Verify registration OTP and activate account | No |
| `POST` | `/api/auth/resend-otp` | Resend signup or password-reset OTP | No |
| `POST` | `/api/auth/login` | Email/password login, returns JWT + user payload | No |
| `POST` | `/api/auth/google` | Google OAuth sign-in | No |
| `POST` | `/api/auth/apple` | Apple Identity Token sign-in | No |
| `POST` | `/api/auth/forgot-password` | Request password reset OTP | No |
| `POST` | `/api/auth/reset-password-otp` | Verify reset OTP and set new password | No |
| `POST` | `/api/auth/change-password` | Change password while authenticated | Yes |

### User, Bootstrap & Cross-Device Events (`/api/user`)

| Method | Path | Description | Auth |
| :--- | :--- | :--- | :---: |
| `GET` | `/api/user/me` | Full authenticated user profile and summary metrics | Yes |
| `GET` | `/api/user/bootstrap` | Single-request startup payload (`user`, `workoutSchedule`, `workoutPlans`, `completedWorkouts`, `nutrition`) | Yes |
| `GET` | `/api/user/events` | Cross-device SSE stream (`connected`, `sync`, `: ping`), supports `since` query param, `Last-Event-ID` header, and `once=1` | Yes |
| `GET` / `PUT` | `/api/user/profile` | Read or update athlete profile, goals, body measurements, macro targets, and optional RHR | Yes |
| `PUT` | `/api/user/profile/target` | Update target weight, step goal, fitness goal, and calorie/macro targets | Yes |
| `POST` | `/api/user/upload-media` | Upload `avatar` or `wallpaper`/`cover` image (multipart or base64, max 5 MB) to Cloudinary | Yes |
| `DELETE` | `/api/user/media/<media_type>` | Remove `avatar` or `wallpaper`/`cover` from Cloudinary and profile | Yes |
| `GET` / `POST` | `/api/user/body-condition` | Fetch latest or record body condition log (weight, height, body fat, muscle mass, BMI) | Yes |
| `DELETE` | `/api/user/body-condition/<log_id>` | Delete a body condition log entry | Yes |
| `POST` | `/api/user/heart-rate` | Log instantaneous BPM to Firebase RTDB | Yes |
| `POST` | `/api/user/resting-heart-rate` | Log resting heart rate (BPM) to Firebase RTDB | Yes |
| `GET` / `POST` | `/api/user/sleep` | Fetch sleep logs or record sleep duration and stage breakdown | Yes |
| `GET` / `POST` | `/api/user/steps` | Fetch daily step breakdown or upsert steps for a time interval | Yes |

### Workouts & Nutrition (`/api/user`)

| Method | Path | Description | Auth |
| :--- | :--- | :--- | :---: |
| `GET` / `POST` | `/api/user/workout` | Paginated workout logs (`status`, `limit`, `offset`) or log a new session | Yes |
| `GET` | `/api/user/workout/schedule` | Materialize and return schedule for `[startDate, endDate]` from active plan + overrides | Yes |
| `PUT` | `/api/user/workout/by-date/<date_str>` | Customize workout, toggle rest day, or save date log (`YYYY-MM-DD`) | Yes |
| `PUT` / `DELETE` | `/api/user/workout/<log_id>` | Update or delete a specific workout log | Yes |
| `GET` | `/api/user/exercises` | Filterable exercise catalog | Yes |
| `GET` / `POST` | `/api/user/workout-plans` | List user split plans or create a new plan | Yes |
| `POST` | `/api/user/workout-plans/<plan_id>/activate` | Set active workout plan and re-materialize future uncustomized days | Yes |
| `PUT` / `DELETE` | `/api/user/workout-plans/<plan_id>` | Update plan structure or delete a plan | Yes |
| `GET` / `POST` | `/api/user/meals` | Fetch daily/weekly nutrition summary & meal logs, or log a meal (with optional auto-estimate) | Yes |
| `PUT` / `DELETE` | `/api/user/meals/<meal_id>` | Edit or remove a meal log entry | Yes |
| `GET` | `/api/user/foods` | Search catalog foods (`q`, `category`, `limit`) | Yes |
| `POST` | `/api/user/meals/estimate` | Estimate calories and macros for a food query by grams or servings | Yes |

## Testing & CI

`.github/workflows/ci.yml` runs both verification jobs on pushes to `main`/`develop` and pull requests to `main`:

- **Backend (`api/`, requires running MySQL 8.0; tests use `MYSQL_TEST_DB` defaulting to `shwi_db_test`)**:

  ```bash
  cd api
  python -m compileall -q .
  python -m unittest discover -s test -p "test_*.py" -v
  ```

- **Frontend (`ui/`)**:

  ```bash
  cd ui
  npm run lint
  npm run build
  ```
