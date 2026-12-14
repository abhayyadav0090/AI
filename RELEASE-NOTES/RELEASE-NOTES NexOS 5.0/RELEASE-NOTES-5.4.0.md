# NexOS 5.4.0 — Cross-Device Focus Sync, 52-Week Habits, Fixed Sidebar & Clean Architecture

## Highlights
- **Cross-Device Focus Sync & Persistent Timer Durations (`pomodoroPrefs`):**
  - User-configured timer durations (`#focus-duration`, `#short-duration`, `#long-duration` / Enterprise timer settings) are now persisted in MongoDB `state.pomodoroPrefs` and 3-way merged across devices and refreshes—preventing profile/preset boots from resetting custom durations (e.g. `25 / 5 / 10` reverting to `15 / 3 / 10`).
  - `pomState.sessionCount` and `Session X of 4` now sync against `state.pomodoroLog` (`NexFocusSession.completedSessionCount(todayLogs)`), keeping completed session counts and cycle dots consistent across phone and desktop.
  - Added throttled focus-tab background pull (`pullClassicStateOnFocus()`) and live Focus re-hydration inside `renderAfterRemoteMerge()`.
  - Clarified Focus streak label from `Longest Streak` to **`Longest Session Streak`** across Classic and Enterprise.
- **52-Week Habit Analytics & Heatmaps:**
  - Upgraded per-habit detail heatmaps (`lib/frontend/habits.js`) and Analytics habit heatmaps (`public/app.js`, `public/enterprise.js`, `public/index.html`, `public/enterprise.html`) from 12 weeks (`84` days) to **52 weeks (`364` days)**.
- **Fixed Enterprise Sidebar:**
  - Switched Enterprise desktop `.sidebar` (`public/enterprise.css`) to `position: fixed` with `.main-wrapper` offset matching Classic so the sidebar never scrolls away with page content.
- **Clean Project Architecture (`lib/server/`, `lib/frontend/`, `docs/icons/`, `deploy/`):**
  - Separated backend Node.js modules into `lib/server/` and shared browser modules into `lib/frontend/` (served at `/lib/frontend`).
  - Moved app favicons/PWA icons out of `public/` into `docs/icons/` beside `docs/screenshots/` (served at `/docs/icons` with `/favicon.ico` compatibility route).
  - Grouped deployment configs (`nginx.conf`, `nginx.docker.conf`, `render.env.example`) into `deploy/`.
- **Security, Sync & Kanban Performance Hardening (`scripts/test-security-sync-530.js`):**
  - Enforced fail-closed `GOOGLE_CLIENT_ID` + `aud` check, bounded token revocation (`revokedTokenHashes`), `accountEmail` `409 ACCOUNT_MISMATCH` guard on `PUT /api/state`, HMAC domain-separated Calendar token encryption + OAuth `nonce` cookie binding, per-user PDF parse limits, strict XSS/control-char/prototype-pollution sanitization across Classic, Enterprise, Recovery Center, and Service Worker notifications, and single-pass `renderKanban()` optimization.
- **Cache Invalidation:** Bumped Service Worker cache to `nexos-shell-v54` and versioned all HTML/CSS/JS/manifest assets to `?v=5.4.0`.
