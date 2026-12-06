# NexOS 5.1.3 — Live Insights Accuracy & Contextual Intelligence

**Release type:** Data accuracy, AI context reliability & security isolation release

NexOS 5.1.3 eliminates misleading daily progress summaries and AI context omissions across Classic and Enterprise by introducing a canonical time-scoped workspace context builder, an authenticated server-side Live Insights pipeline with factual self-correction and per-user data isolation, live Study Studio integration, and updated Service Worker cache invalidation.

## Root causes resolved

- **Lifetime-as-today task conflation (`public/app.js`, `public/index-redesign.html`):** Classic `buildSystemContext()` previously aggregated all tasks matching `col === 'done'` with no `doneAt` date boundary check and labeled the lifetime count as `"Completed today"`. Enterprise `enterpriseWorkspaceContext()` omitted `doneAt` and sliced `state.tasks.slice(0, 24)` arbitrarily before summarizing, while Enterprise's non-helper insight fallback also displayed lifetime `done` task counts alongside focus minutes.
- **Truncated pending habits & stale streaks (`public/app.js`, `public/index-redesign.html`):** Classic sliced active tasks (`.slice(0, 24)`) and pending habits (`.slice(0, 12)`), hiding true open totals, while Enterprise sliced `.slice(0, 12)` habits, read stale stored `h.streak` values instead of live `NexHabits.stats()`, and applied raw `.slice(0, 5800)` concatenation truncation across JSON payloads.
- **Missing Study Studio & ungrounded AI recommendations (`server.js`):** Live Insights previously used `POST /api/complete` with a single-line system instruction, no Study Studio due revision / exam plan / document workload, and no post-generation validation against hallucinated lecture names or unsupported `"Pomodoro protects your active streaks"` claims.

## Canonical context & time-boundary engine

- **Shared context module (`public/workspace-context.js`):** Added UMD module `NexWorkspaceContext` (loaded in Classic [`public/index.html`](../../public/index.html), Enterprise [`public/index-redesign.html`](../../public/index-redesign.html), [`public/sw.js`](../../public/sw.js), and [`server.js`](../../server.js)) providing:
  - Explicit IANA timezone and local calendar boundaries (`validTimeZone`, `localDateKey`, Monday–Sunday `weekBounds`), handling midnight transitions and distinguishing `completedToday`, `completedThisWeek`, `completedLifetime`, and `completedUndated` (undated legacy `done` tasks never inflate today's or this week's counts).
  - Exact pending/active counts across all stages (`todo`, `inprogress`, `review`, `overdue`, `dueToday`) without pre-count slicing.
  - Complete pending habit collection backed dynamically by `NexHabits.stats()`, separating completed today, actionable pending, weekly-goal-already-met rest days, paused/archived habits, and true `streakAtRiskToday` flags (`focusSessionsProtectHabitStreaks: false`).
  - Study Studio aggregation (`dueRevisions`, `pendingExamTopics`, `documents`) paired with verbatim pending lecture tasks and habits plus explicit `dataStatus` (`UNAVAILABLE`) reporting when sources are unavailable.

## Backend grounding, Study enrichment & multi-account isolation

- **`POST /api/insights` (`server.js`):**
  - Authenticated endpoint (`requireAuth`, `aiLimiter`, `aiDailyLimiter`, `Cache-Control: private, no-store`) querying `UserState`, `StudyReview`, `StudyExamPlan`, `StudyDocument`, and `PushPreference` strictly scoped to `req.userId`.
  - Rejects cross-account `userId` (`403`) or `accountEmail` (`409 ACCOUNT_MISMATCH`) mismatches.
  - Validates Gemini responses via `validateInsightText()` against lifetime-vs-today attribution leaks, logged focus-today mismatches, unsupported habit-streak protection claims, undercounted pending habits (`"only 2..."`), ungrounded lecture name substitutions, and invented Study metrics, performing one targeted self-correction retry before falling back safely to `buildGroundedLocalInsight()` if needed.
- **`POST /api/chat`, `POST /api/complete`, and `GET /api/bootstrap` (`server.js`):** Expanded system context ceilings (`10,000` chars on `/api/chat`, `8,000` chars on `/api/complete`), injected authenticated `req.userId` Study Studio workload into `/api/chat`, and exposed `aiConfigured` in `/api/bootstrap`.
- **Classic & Enterprise UI integration (`public/app.js`, `public/index-redesign.html`):** Routed signed-in Live Insights (`getDailyInsight()`, `syncClassicInsightBanner()`, `refreshDailyInsight()`) through `POST /api/insights` with request-sequence race protection and cache/DOM clearing on account change or logout, preserved finite `doneAt` across Classic/Enterprise mapping, and updated `nexLocalInsight()` identically across both shells so zero-streak habits no longer assert active streak continuation.

## Version & cache alignment

- Package version (`package.json`, `package-lock.json`) and Docker label (`com.nexos.version`): `5.1.3`
- Versioned static asset queries across HTML, legal pages, and Service Worker: `?v=5.1.3` (including `/workspace-context.js?v=5.1.3`)
- Service Worker shell cache namespace (`public/sw.js`): `nexos-shell-v51`

## Verification

- Added comprehensive test suite [`scripts/test-live-insights-513.js`](../../scripts/test-live-insights-513.js) covering the 22-lifetime/0-today reproduction case, mixed/midnight/multi-timezone boundaries, empty history, 55-habit / 30-task non-omission, Study lectures & verbatim names, streak truthfulness, `POST /api/insights` validation/retry/fallback, Study DB outage handling, multi-account `req.userId` isolation, and headless browser CDP checks across view switches, reloads, guest mode, and account clearing in Classic and Enterprise.
- Updated `package.json` `test` script (`79` total commands: `19` syntax checks + inline Enterprise JS check + `59` regression/CDP test scripts) and verified full `npm.cmd test` and `git diff --check` passing with exit code `0`.
