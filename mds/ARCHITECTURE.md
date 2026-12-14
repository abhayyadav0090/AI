# NexOS — Architecture & Design Decisions

Updated for NexOS 5.4.1 (**Light Mode & Daylight Polish, Habit Sync & Heatmap Fixes, Scroll Locks & Focus Hover Contrast**). This document describes what the code does today. For exact HTTP routes and request/response shapes see [API.md](API.md).

## System overview

```text
Browser
  Classic     index.html + style.css + design.css + ui.js + adaptive.js + focus-session.js + workspace-context.js
              + onboarding.js + app.js + attach.js + chat-tasks.js + habits.js + derail.js + study.js + push-client.js
  Enterprise  enterprise.html + enterprise.css + enterprise.js + adaptive.js + focus-session.js + workspace-context.js
              + onboarding.js + push-client.js + attach.js + chat-tasks.js + habits.js + derail.js + study.js
  Shared      sw.js (service worker), recover.html, contact.html, privacy.html
        |
        |  HTTPS, JSON, httpOnly cookie (`token`)
        v
Express server (server.js, lib/server/attachments.js, lib/server/nexai-reliability.js, lib/server/nexai-providers.js,
                lib/server/habit-reminders.js, lib/server/study.js, lib/server/study-mindmap.js, lib/server/study-planner.js,
                lib/server/study-reminders.js)
        |                       |                          |                          |
        v                       v                          v                          v
MongoDB Atlas           Google Gemini API          Cloudflare Workers AI      Web Push / Optional OAuth
(User, UserState,       (GEMINI_API_KEY stays      (CF_ACCOUNT_ID +           (VAPID push services,
 Chat, Push*, Study*)    on the server; Gemini +    CF_API_TOKEN stay on       Google Calendar API)
                         Gemma failover chain)      server; Flux.1 Schnell)
```

There is no build step and no frontend framework. Classic and Enterprise are two UI shells over the same user account and the same persisted workspace document (`UserState.data`).

## Frontend

### Two experiences
- **Classic** (`/`, `/classic`): [`public/index.html`](../public/index.html), paired with [`public/style.css`](../public/style.css), [`public/design.css`](../public/design.css) (Soft and Glass design systems, light/dark/system themes, and accessible accent presets), [`public/ui.js`](../public/ui.js), and [`public/app.js`](../public/app.js).
- **Enterprise** (`/enterprise`, `/enterprise.html`, `/redesign` — legacy `/index-redesign.html` redirects cleanly to `/enterprise`): [`public/enterprise.html`](../public/enterprise.html), paired with [`public/enterprise.css`](../public/enterprise.css) and [`public/enterprise.js`](../public/enterprise.js), supporting five CSS-variable themes (`apple-dark`, `apple-light`, `cyber-aubergine` default, `cobalt-lime-dark`, `violet-orchid-dark`) persisted via `nexos_enterprise_theme`. It reads and writes the shared workspace schema through a mapping layer verified by [`scripts/test-enterprise-bridge.js`](../scripts/test-enterprise-bridge.js).

### Mobile-First Architecture (5.0.0 Horizon)
Desktop layouts (`> 900px` Classic, `> 768px` Enterprise) retain sidebar workspaces and multi-column grids, while narrow viewports switch to a touch-first mobile architecture:

- **Unified mobile page gutter:** At `<= 900px` Classic aligns `:root` and `html[data-design] body` `--page-pad` to `12px` across Soft and Glass styles so `.view-container` padding (`var(--page-pad)`) and swipeable `.kanban-board` negative inline margins stay flush with zero horizontal overflow down to `320px`.
- **Intentional Home hierarchy:**
  - **Classic (`#view-dashboard.active`):** Flex column ordering places compact hero greeting + date (`hero`), slim adaptive toolbar (`#classic-dash-bar`), a 2×2 interactive `.stats-grid` KPI strip, prioritized Home widgets (`#classic-dashboard-widgets`), and secondary setup/onboarding cards (`#guide-card`) in immediate vertical succession so primary tasks sit cleanly above the fold (`~295px` below topbar on `390×844`). Only `#view-dashboard.active` displays flex so switching to Kanban/Focus/Notes completely hides Dashboard beneath.
  - **Enterprise (`#pane-dashboard`):** Compact view banner, mobile-only NexAI quick-ask pill bar (`#ent-mobile-ask-form` submitting through `askEnterpriseFromHome()`), wrapping quick action strip (`.quick-action-strip`, non-clipping down to 375px), slim `#ent-dash-adaptive-bar`, 2×2 `.kpi-grid`, and draggable/resizable `#ent-dashboard-grid` widgets.
- **Collapsible mobile onboarding (`public/app.js`, `public/style.css`):** At `<= 900px`, `#guide-card` starts collapsed (`.guide-card.is-collapsed`) with an explicit expand/collapse control, while `> 900px` desktop always keeps steps expanded and synchronizes across breakpoint-crossing `resize` events.
- **Reversible Edit Home & Workspace Sheet:** Permanent Home preset pills are hidden on narrow screens behind `#classic-mobile-edit-home-btn` and `#ent-mobile-edit-home-btn`. Tapping them opens scrollable bottom-sheet modals (`#classic-horizon-edit-modal` / `openClassicHorizonEditModal()` and `#modal-ent-edit-home` / `openEnterpriseEditHomeSheet()`). All preset switches and widget layout changes preview live against workspace prefs and non-running Pomodoro durations; **Cancel** restores both `adaptivePrefs` and timer durations cleanly, **Reset** restores default widget order/visibility, and **Done** commits the layout.
- **Mobile navigation, layering & keyboard safety:**
  - Fixed 4+1 bottom bars (`#bottom-nav` using `navigation.mobilePrimary` in Classic and `#mobile-bottom-nav` in Enterprise) render active pills and delegate secondary destinations to responsive slide-out drawers (Classic mobile `.sidebar` sits at `z-index: 2500`, backdrop at `2490`).
  - `initClassicMobileKeyboardGuard()` and `initEnterpriseMobileKeyboardGuard()` watch `focusin`, `focusout`, and `window.visualViewport` resize events to toggle `body.mob-keyboard-open` during mobile text/composer focus, translating the fixed bottom navigation offscreen with `pointer-events: none` and hiding Classic `#fab`.
- **Mobile module ergonomics:**
  - Wrapping stage-switcher tabs (`#classic-kanban-stage-tabs`, `#ent-kanban-stage-tabs`: `All`, `To Do`, `Progress`, `Review`, `Done` with live counts) isolate single columns cleanly on phones without right-edge clipping, and Enterprise hides trailing card metadata ID spans at `<= 520px`.
  - Classic and Enterprise Focus views size rings cleanly for `<= 640px`, Enterprise keeps `.zen-exit-btn` forced hidden (`display: none !important`) unless `body.zen-mode` is active, Classic `#note-editor.is-open` respects bottom safe-area clearance, and embedded Study Studio adds `max(76px, calc(68px + env(safe-area-inset-bottom, 0px)))` bottom bar clearance at `<= 768px`.

### State, Adaptive Preferences & Recent Removal (4.9.0–5.0.0)
Classic holds one core `state` object: `tasks`, `habits`, `notes`, `pomodoroLog`, `pomodoroStats`, `dailyPlan`, `dueNotificationsSeen`, `theme`, `design`, `currentNoteId`, `seeded`, `hideGuide`, `usedAI`, `profile` (plus `adaptivePrefs` and `trash` when populated). Every module follows **state → render → event**: handlers mutate `state`, persist via `saveState()` / `scheduleCloudSave()`, and invoke matching `render*()` functions.

- **Adaptive personalization (`public/adaptive.js`, `public/onboarding.js`):**
  - `NexAdaptive` (`SCHEMA_VERSION = 1`) manages workspace profiles (`balanced`, `deep-work`, `study`, `minimal`, plus `custom`) and strict normalized `adaptivePrefs` sections:
    - `general`: `landingView` (`dashboard`, `kanban`, `focus`, `habits`, `notes`, `analytics`, `calendar`, `study`, `ai`), `startupBehavior` (`landing` | `last`). Kept in the normalized schema and server validation for backward compatibility, while runtime fresh launches strictly open Home Dashboard (`dashboard`).
    - `appearance`: `accentPreset` (`theme`, `cobalt`, `emerald`, `violet`, `amber`), `textScale` (`90`, `100`, `110`, `120`), `interfaceDensity` (`compact`, `comfortable`, `spacious`), `reducedMotion`, `highContrast`.
    - `workspace`: ordered `widgets` / `hiddenWidgets` (`tasks`, `pomodoro`, `habits`, `notes`), `widgetSizes` (`compact`, `normal`, `wide`), `minimalChrome`, `focusEmphasis`.
    - `navigation`: `sidebarMode` (`expanded` | `compact`), `pinned` and `collapsedGroups` remain in the stored preference schema for backward compatibility, but sidebar rendering ignores them and no pin/category controls are exposed. `hidden` (optional non-dashboard views), `order`, and `mobilePrimary` (4 fixed mobile bottom-nav slots) remain active.
    - `accessibility`: `focusHighlight` (`standard` | `strong`).
    - `focusMode`: `autoZenOnStart`.
    - `onboarding`: `welcomeCompleted`, `welcomeSkippedAt`, `tourCompleted`, `tourSkippedAt`, `dismissedHints` (`cmd-center`, `sidebar-compact`, `pin-nav`, `dash-customize`, `settings-search`, `focus-mode`), `neverShowHints`, `version`.
  - Both shells include a `Ctrl+K` Command Center, tabbed Settings Control Center with live keyword filtering, one flat ordered sidebar view list (no Pinned section or category headings; compact icon rail support remains in both), and server-validated `adaptivePrefs` via `sanitizeServerAdaptivePrefs()` in `server.js`.
- **Intentional Removal of Sidebar `Recent` (5.0.0):**
  - Sidebar `#classic-nav-recent` and `#ent-nav-recent` DOM containers, sidebar empty-state/slot styles, visit tracking helpers (`recordVisit`, `getVisibleRecent`, `RECENT_VISIBLE_LIMIT`, `RECENT_HISTORY_LIMIT` in `public/adaptive.js`), and server `navigation.recent` / `navigation.recentUpdatedAt` output (`sanitizeServerAdaptivePrefs()` in `server.js`) were completely removed.
  - Both client `NexAdaptive.sanitizePrefs()` and server `sanitizeServerAdaptivePrefs()` silently drop legacy `navigation.recent` and `recentUpdatedAt` fields on load or save without rejecting payloads or modifying `pinned`, `order`, `hidden`, `collapsedGroups`, `mobilePrimary`, or `general.startupBehavior === 'last'` (`nexos_classic_last_view_v1` / `nexos_ent_last_view_v1`).
- **Session-Scoped Reload View Restoration (5.1.1+):**
  - Fresh application launches (homescreen/PWA icon launch including `/?source=pwa`, new tab, closed browser/PWA relaunch, link navigation, back/forward, logout) **always** open **Home** (`dashboard`)—even if `adaptivePrefs.general.startupBehavior` is `'last'` or a custom `landingView` is configured—and clear transient view state (`nexos_session_view_classic_v1` / `nexos_session_view_enterprise_v1`) plus legacy durable `nexos_last_view_*` keys.
  - Only an active-session page reload (`navigation.type === 'reload'`) restores the exact current view (including Study Studio) synchronously inside `<head>` (`<script data-nexos-boot-script>`) before first paint so Dashboard never flashes.

Persistence & Optimistic Sync:
- **Guest:** Browser only (`localStorage`). NexAI is disabled; Action Board and Day derailed present scripted demos.
- **Signed in:** Account-scoped `localStorage` cache hydrates first paint, startup loads `GET /api/bootstrap` (returning user, workspace `state`, `workspaceUpdatedAt`, and `workspaceRev`), and writes use `PUT /api/state` with `expectedRev` revision checks (`409 STATE_CONFLICT` triggers 3-way merge / conflict resolution).

### Focus session accounting (5.1.0–5.1.1)
- Classic and Enterprise use the shared `public/focus-session.js` accounting helpers. A focus session has a stable `sessionId`, closed active-time segments, an optional current `activeSince` timestamp, and a running/paused/completed state persisted in the shell-specific localStorage timer record and synced via `state.activeFocusSession` (with cleared tombstones and log completion checks).
- `pomodoroLog` is the daily reporting source: each session upserts one record per local calendar date, keyed by `sessionId + date`. Pausing flushes elapsed work immediately; running sessions checkpoint periodically and on visibility/page lifecycle changes; completion updates the same record rather than appending a second fixed-duration row (with full-duration fallback on synthetic/clock-skew completions).
- Each active interval is split at local midnight using local calendar boundaries, so a session spanning two days contributes only its actual active minutes to each day. Merge logic deduplicates by stable session identity and prevents a newer but smaller stale snapshot from reducing logged minutes. Legacy log rows without `sessionId` retain the previous merge behavior.
- Focus Dashboard today KPIs (`#stat-focus-val` / `#kpi-focus-val`), Today's Focus Metrics side panel (`#focus-stat-total-mins` / `#pomo-total-today`), all-time totals (`#kpi-focus-trend` / reconciled `pomodoroStats`), Analytics, and NexAI summaries consume the same daily log and format values consistently to two decimals via `NexFocusSession.formatMinutes()`. Cross-device restoration recomputes remaining timer duration deterministically from `restoredFocus` so paused and running sessions align across devices even when local storage is empty or stale.

### Service worker and installability
`public/sw.js` precaches both app shells, `/lib/frontend/*` modules, `/docs/icons/*` brand icons, and stylesheets (currently `CACHE = 'nexos-shell-v541'` with `?v=5.4.1` query strings). Versioned assets (`?v=x.y.z`) use `Cache-Control: public, max-age=31536000, immutable`; HTML uses `public, max-age=60, stale-while-revalidate=300`; `/enterprise` stays network-first; `/api/*` requests bypass SW caching.

### Shared Feature Modules
- **Voice (`3.2.0`+):** Browser Web Speech API recognition fills chat/task/Action Mode inputs without duplicate transcript appending or auto-submit.
- **Attachments (`3.3.0`, `lib/frontend/attach.js`, `lib/server/attachments.js`):** Client compresses/validates up to 3 files (6 MB combined) as base64 on `POST /api/chat`; server sniffs file bytes/extensions and injects inline binary or truncated UTF-8 text (60,000 chars max) without storing files.
- **Chat Task/Habit/Note Quick Actions (`3.4.9`–`3.5.0`, `public/chat-tasks.js`):** Parses actionable assistant replies into one-tap buttons across both shells with idempotent undo support.
- **Day Derailed (`4.0.0`, `public/derail.js`):** Sends up to 20 open due/overdue tasks in one `POST /api/complete` request and shifts approved tasks (`<= 8`) to tomorrow via the normal workspace save.
- **Habits (`4.2.0`–`5.4.1`, `lib/frontend/habits.js`, `lib/server/habit-reminders.js`):** Computes daily and Monday–Sunday weekly-goal streaks, 30-day completion rates, since-start completed/missed metrics (`createdKey`) and worst missed streaks, **52-week (`364`-day) heatmaps**, milestones, paused (`archived: true`) habits, reordering, compact single-line composers with a 5-preset palette + non-destructive DOM sync (`NexHabits.syncPaletteUi`) + custom HSV gradient/hue/shade/`#HEX`/Chromium `EyeDropper` popover (`#nexos-habit-color-popover`), `Stats`/`Hide` detail charts, colour-agnostic diagonal-hatched `.hm-miss` cells, right-edge heatmap scroll preservation, and due push checks while leaving stored `streak` unchanged.
- **Study Studio (`4.1.0`–`5.4.1`, `lib/frontend/study.js`, `lib/server/study.js`, `lib/server/study-mindmap.js`, `lib/server/study-planner.js`, `lib/server/study-reminders.js`):** Native shell-integrated workspace across Classic and Enterprise providing document library upload/search, tutor Q&A, quizzes, flashcards, editable hierarchical mindmaps, SM-style spaced revision queue, exam checklists, `.ics` export, and optional Google Calendar OAuth sync.

## Backend

### Routes, middleware & limits
See [API.md](API.md). General middleware order in `server.js`: `helmet` CSP, `compression`, `morgan`, conditional JSON parser (`2mb` default; `POST /api/chat` uses `9mb` and `POST /api/study/docs` uses `6mb` inside their routes after auth & limiters), `cookieParser`, `/api` `Origin` allow-list + CORS (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`), `/api` `globalLimiter` (`600` reqs / 15 min / IP), optional `LEGACY_REDIRECTS_JSON` 302 HTTPS redirects, static asset headers, and deferred DB connection check for stateful `/api/*` paths.

### Data model
| Collection | Holds | Indexes |
|---|---|---|
| `User` | Google ID, email, name, `nameCustom`, picture, `sessionsValidAfter` | `googleId` (unique) |
| `UserState` | Workspace document (`data`) and integer revision (`rev`) | `userId` (unique) |
| `Chat` | Title and up to 200 messages (`role`, `content`, `incomplete`, `incompleteReason`, `ts`); max 100 chats per user | `{ userId, updatedAt: -1 }` |
| `PushSubscription` | Browser Web Push endpoint, `keys` (`p256dh`, `auth`), `app: 'nexos'`, `sentKeys`, `lastSeenAt` | `endpoint` (unique), `userId`, `{ userId, updatedAt: -1 }` |
| `PushPreference` | `reminderTime` (`HH:MM`), `enabled`, `timeZone` (default `Asia/Kolkata`) | `userId` (unique) |
| `StudyDocument` | Study upload metadata (`title`, `subject`, `fileName`, `kind`, `size`, `pages`, `chunkCount`, `contentHash`, `truncated`) | `{ userId, createdAt: -1 }`, `{ userId, contentHash }` (unique) |
| `StudyChunk` | Extracted document chunk (`userId`, `documentId`, `idx`, `page`, `heading`, `text`) | `{ userId, documentId, idx }`, `{ userId, text, heading }` text index (`study_text`) |
| `StudyMindmap` | Saved hierarchical study mindmap (`title`, `topic`, `sourceTitle`, `documentId`, normalized `root` tree) | `userId`, `{ userId, updatedAt: -1 }` |
| `StudyReview` | Spaced revision card (`topic`, `prompt`, `answer`, `dueAt`, `intervalDays`, `repetitions`, `ease`, `lastRating`, `sourcePage`) | `userId`, `{ userId, dueAt: 1 }`, `{ userId, topic, documentId }` |
| `StudyExamPlan` | Exam target & checklist (`title`, `subject`, `examDate`, `dailyMinutes`, `studyTime`, `timeZone`, `topics`, `completedTopics`) | `userId`, `{ userId, examDate: 1 }` |
| `StudyCalendarConnection` | AES-GCM encrypted Google Calendar OAuth `refreshToken` and granted `scope` | `userId` (unique) |

### NexAI flow (`server.js`, `lib/server/nexai-reliability.js`, `lib/server/nexai-providers.js`)
1. The browser builds a structured time-scoped workspace context via `NexWorkspaceContext` (`<= 10,000` chars `system`) and posts `{ chatId?, message, system?, attachments?, stream? }` to `POST /api/chat`, which also enriches signed-in chats with `req.userId`-scoped Study Studio workload. Simple non-attachment greetings return a fast local response without hitting Gemini or sending workspace context.
2. `requireAuth` checks the `token` JWT cookie against the in-memory `authCache` (`AUTH_CACHE_TTL_MS = 60000`, `AUTH_CACHE_MAX = 500`, invalidated on sign-in, rename, or deletion).
3. The server loads the latest `CONTEXT_MESSAGES = 24` messages from MongoDB (or a character-budgeted slice via `buildHistory()` when look-back recall triggers), sanitizes history, detects continuation/diagnostic/deictic follow-ups, routes each task through `selectRouteForTask()` in `lib/nexai-providers.js` (`fast_lite`, `balanced_chat`, `structured_json`, `reasoning_capable`, `image_gen` with task-specific `maxOutputTokens`, Gemini 4 `thinkingLevel`, and Gemma exclusion for binary attachments or strict JSON), skips models in per-model cooldown, retries first-token timeouts (`GEMINI_FIRST_TOKEN_TIMEOUT_MS`), logs per-model usage/fallback telemetry, and fails over immediately on `429`/`404`/`400`/`5xx` via `streamWithAutoContinuation` (SSE) or `askWithAutoContinuation` (JSON).
4. Only when text is produced (or partial streamed text arrived before interruption) does `persistChatTurn()` append the turn (`incomplete`, `incompleteReason`) and prune old chats above `100`.
5. **Live Insights (`POST /api/insights`)** queries `UserState` and Study Studio collections strictly for `req.userId`, optionally serves a `90s` in-memory `insightsCache` when `allowCache: true` and workspace/study summary keys match, validates factual time-period, habit/lecture, and streak invariants via `NexWorkspaceContext.validateInsightText()`, runs a targeted retry on mismatch, and falls back to `buildGroundedLocalInsight()` if needed.
6. **Action Mode** calls `POST /api/complete` and applies only user-approved mutations via client state.
7. **Image Generation (`POST /api/image`)** accepts `/image <prompt>`, natural-language image requests, or explicit image-mode toggles from Classic and Enterprise, calls Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell` via `generateCloudflareImage()`), returns `data:image/*;base64,...` for in-session preview, download, and regeneration, and persists only a lightweight `Generated image for: "..."` text marker in `Chat` (never storing base64 image payloads in MongoDB).

### Study Studio (`lib/server/study.js`, `lib/server/study-mindmap.js`, `lib/server/study-planner.js`)
- **Library & Chunking (`lib/server/study.js`):** Accepts up to 4 MB raw base64 PDF (via `pdfjs-dist` with `isEvalSupported: false`, up to 300 pages, 600,000 chars) or UTF-8 `.txt`/`.md`, enforcing per-user concurrency limits and user quotas (20 docs / 1,500 chunks of `<= 1,200` chars). Original file bytes are never stored.
- **Tutor Retrieval:** Scopes under `<= FULL_CONTEXT_CHUNKS` (`66`) chunks send whole excerpts (`mode: "full"`); larger scopes run MongoDB `$text` search (with optional 1-call keyword expansion) strictly prefixed by `userId` (`mode: "search"`).
- **Quizzes, Flashcards & Mindmaps:** `/quiz` and `/flashcards` sample up to 40 chunks (or 12 topic-matched chunks), shuffle MCQ options server-side, and return validated source citations. `/mindmaps/generate` samples up to 24 chunks (or 14 topic chunks) into a draft tree (`MAX_NODES = 65`, `MAX_DEPTH = 4`, `MAX_CHILDREN_PER_NODE = 8`), saved up to `MAX_MINDMAPS = 40` in `StudyMindmap`.
- **Revision Queue, Exam Plans & Calendar (`lib/server/study-planner.js`):** Manages up to 500 spaced-revision items (`POST /reviews` deduplicates `{ userId, topic, documentId }`), exam time-block schedules (`StudyExamPlan`), `.ics` exports, and optional Google Calendar API sync via encrypted refresh tokens (`StudyCalendarConnection`).

### Reminders
An in-process scheduler (`server.js:943`) runs every 5 minutes across signed-in Web Push subscribers (`app: 'nexos'`), evaluating due tasks, overdue/due habit reminders (`lib/server/habit-reminders.js`), and due study revision reminders (`lib/server/study-reminders.js`) inside each user's configured `timeZone` (`DEFAULT_TIME_ZONE = 'Asia/Kolkata'`), de-duplicated via `PushSubscription.sentKeys`.

## Security model

- **API keys:** `GEMINI_API_KEY`, `CF_ACCOUNT_ID`, and `CF_API_TOKEN` remain strictly server-side.
- **Sign-in & deletion invalidation:** Google ID tokens are verified via `google-auth-library`; NexOS issues a 7-day `token` JWT in an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production or HTTPS). `DELETE /api/me` wipes all NexOS user collections (`Chat`, `StudyChunk`, `StudyDocument`, `StudyMindmap`, `StudyReview`, `StudyExamPlan`, `StudyCalendarConnection`, `UserState`, `PushSubscription`, `PushPreference`), advances `User.sessionsValidAfter`, invalidates `authCache`, and clears cookies.
- **Origin & XSS defense:** Foreign origins not in `ALLOWED_ORIGINS` receive `403 ORIGIN_NOT_ALLOWED`; `sanitizeWorkspaceState()` strips `__proto__`, `constructor`, `prototype`, rejects `$`-prefixed keys (`400 BAD_STATE`), caps nesting at depth 24, and enforces server-side schema normalization on `adaptivePrefs`; user/AI strings are HTML-escaped (`escHtml`) in UI rendering.
- **CSP (`helmet` in `server.js`):** Allows `'self'`, `'unsafe-inline'` scripts/styles (needed by current inline scripts/event handlers), `cdn.jsdelivr.net`, Google Sign-In (`accounts.google.com`), Google Fonts, and `https:`/`data:`/`blob:` images. Eliminating `'unsafe-inline'` via nonces/hashes and event delegation remains a future hardening pass.

## Scaling & performance notes

- **Startup & caching:** Combined `GET /api/bootstrap` + account-scoped local hydration + `lean()` queries keep initial loads single-round-trip; `PUT /api/state` uses integer `rev` checks for conflict-safe multi-tab sync; Chart.js lazy-loads on Analytics open; Enterprise clock updates every 15 seconds.
- **Single-instance constraints:** Rate-limit buckets (`600/15m`, AI text `30/min`, `500/day`, image generation `6/min`, `40/day`, Study uploads `12/hr`), `authCache`, recall windows, and the 5-minute push reminder timer live in Node process memory; horizontal scaling requires externalizing counters and running reminders on a single worker. Each user workspace sits in one MongoDB document (`2 MB` body cap; MongoDB 16 MB doc cap).
- **Render Free cold starts:** Idle free instances sleep, so initial startup and scheduled background reminders can pause until traffic resumes.
