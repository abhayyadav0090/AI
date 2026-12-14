# NexOS — Backend API Reference

Updated for NexOS 5.4.1. Base URL: `http://localhost:3000` (dev) · `https://yourdomain.com` (prod).

Responses use `Content-Type: application/json` unless noted (for example SSE streams or `.ics` downloads).

## Conventions

- **Requires login:** routes marked this way require a valid `token` `httpOnly` cookie (set by `POST /api/auth/google`), returning `401 { "error": "Not logged in" }` when missing, invalid, expired, or issued before `User.sessionsValidAfter`.
- **Errors:** standard JSON errors use `{ "error": "<user-safe message>", "code": "..." }` (simple validation errors may omit `code`).
- **Origin check & CORS:** any `/api/*` request with a foreign `Origin` not matching the request host or `ALLOWED_ORIGINS` receives `403` with `code: "ORIGIN_NOT_ALLOWED"`. CORS permits `GET`, `POST`, `PUT`, `PATCH`, `DELETE` with credentials. Unknown `/api/*` paths return `404` with `{ "error": "Not found", "code": "NOT_FOUND" }`.
- **Body limits:** `2 MB` default for JSON routes; `POST /api/chat` allows `9 MB` and `POST /api/study/docs` allows `6 MB` (both parsed inside their route after `requireAuth` and rate limiters). Malformed JSON returns `400 BAD_REQUEST`; oversized bodies return `413 TOO_LARGE`.
- **Rate limits (in-memory):** `600` requests / 15 minutes per IP across `/api` (`429 RATE_LIMIT`); AI routes share per-user limits of `30` requests/minute (`429 RATE_LIMIT`) and `500` requests/day (`429 DAILY_LIMIT`); `POST /api/image` uses per-user limits of `6` images/minute (`429 IMAGE_RATE_LIMIT`) and `40` images/day (`429 IMAGE_DAILY_LIMIT`); `POST /api/study/docs` allows `12` uploads/hour per user (`429 RATE_LIMIT`).

---

## Health, Auth & Account

### `GET /api/health`
Returns server health. No login required.
```json
{ "status": "ok", "db": "connected", "timestamp": "2026-11-29T08:00:00.000Z", "version": "5.3.0" }
```
`db` is `"connected"` or `"idle"`; `version` matches `package.json`.

### `GET /api/config`
Returns `{ "googleClientId": "..." }` (empty string if `GOOGLE_CLIENT_ID` is unset). No login required.

### `POST /api/auth/google`
Verifies Google ID token (`{ "credential": "..." }`) and sets 7-day `token` cookie (`httpOnly`, `SameSite=Lax`, `Secure` in production or HTTPS).
- **200:** `{ "name", "email", "picture" }`
- **Errors:** `400` missing credential · `401` invalid credential or unverified email · `500 AUTH_CONFIG` if `JWT_SECRET` is unset.

### `POST /api/auth/logout`
Clears `token` cookie and returns `{ "ok": true }`.

### `GET /api/me`
Requires login. Returns `{ "_id", "name", "email", "picture" }`.

### `PUT /api/me`
Requires login. Updates display name (`{ "name": "..." }`, stripped of control characters, trimmed, 1–60 chars, sets `nameCustom: true`).
- **200:** `{ "name", "email", "picture" }` · **400:** empty or > 60 chars.

### `DELETE /api/me`
Requires login. Body must be `{ "confirm": "DELETE" }` (else `400`). Deletes the user's `Chat`, `StudyChunk`, `StudyDocument`, `StudyMindmap`, `StudyReview`, `StudyExamPlan`, `StudyCalendarConnection`, `UserState`, `PushSubscription` (`app: "nexos"`), and `PushPreference` records, updates `User.sessionsValidAfter` to invalidate older tokens across devices, clears `authCache`, and clears `token` cookie.
- **200:** `{ "ok": true }`.

---

## Workspace Sync & Bootstrap

### `GET /api/bootstrap`
Requires login. Sets `Cache-Control: private, no-store` and returns identity, saved workspace, timestamp, and optimistic revision in one request:
```json
{
  "user": { "_id": "...", "name": "...", "email": "...", "picture": "..." },
  "state": null,
  "workspaceUpdatedAt": null,
  "workspaceRev": 0,
  "aiConfigured": true,
  "imageConfigured": false
}
```
`workspaceRev` is `0` when no workspace exists yet, otherwise an integer `>= 1`. Does not mutate stored data.

### `GET /api/state`
Requires login. Returns `{ "state": object | null, "updatedAt": timestamp | null, "rev": number }`.

### `PUT /api/state`
Requires login. Saves/replaces the workspace object.

**Request body:** `{ "state": object, "expectedRev": number? }`
- **Payload sanitization (`sanitizeWorkspaceState`):** drops `__proto__`, `constructor`, `prototype`, rejects any key starting with `$` (`400 BAD_STATE`), enforces max object depth `24` (`400 BAD_STATE`), and normalizes `adaptivePrefs` via `sanitizeServerAdaptivePrefs()`:
  - Validates `profileId` (`balanced`, `deep-work`, `study`, `minimal`, `custom`), `general` (`landingView`, `startupBehavior`), `appearance` (`accentPreset`, `textScale`, `interfaceDensity`, `reducedMotion`, `highContrast`), `workspace` (`widgets`, `hiddenWidgets`, `widgetSizes`, `minimalChrome`, `focusEmphasis`), `navigation` (`sidebarMode`, `pinned`, `hidden`, `order`, `collapsedGroups`, `mobilePrimary`), `accessibility` (`focusHighlight`), `focusMode` (`autoZenOnStart`), and `onboarding`.
  - **5.0.0 migration behavior:** Any incoming legacy `navigation.recent` or `navigation.recentUpdatedAt` keys are ignored/stripped cleanly during sanitization without failing validation or altering `pinned`, `order`, `hidden`, `collapsedGroups`, `mobilePrimary`, or `general.startupBehavior`.
- **Optimistic locking (`expectedRev`):**
  - When omitted: unversioned update increments `rev` atomically.
  - When `0`: creates initial `UserState` with `rev: 1`, returning `409 STATE_CONFLICT` if a record already exists.
  - When integer `>= 1`: updates only if current `rev` matches (treating legacy docs missing `rev` as `1`), returning `409 STATE_CONFLICT` with current `{ state, updatedAt, rev }` on mismatch.
  - Non-integer or negative `expectedRev` returns `400`.
- **200:** `{ "ok": true, "updatedAt": timestamp, "rev": number }`.

---

## NexAI Chat & Completion

### `POST /api/chat`
Requires login + `aiLimiter` + `aiDailyLimiter`. Sends a message (and optional files) to Gemini, saving turns only on success (or partial streamed text if interrupted). Sets `Server-Timing` header.

**Request body (`9 MB` max):**
```json
{
  "chatId": "66f0c0ffee...",
  "message": "Help me prioritize my tasks",
  "system": "You are NexAI ... (optional context)",
  "attachments": [{ "name": "assignment.pdf", "data": "<base64>" }],
  "stream": true
}
```
- `chatId` (optional): 24-hex ObjectId. Bad hex returns `400`; unknown/unowned returns `404 CHAT_NOT_FOUND`.
- `message`: string up to `4000` chars (`413 MESSAGE_TOO_LONG` if exceeded). Required unless non-empty `attachments` are attached (`400 BAD_REQUEST`). Non-attachment greetings hit a local fast-path without invoking Gemini.
- `system`: optional context string sliced to `10,000` chars; authenticated chats also append server-scoped `StudyReview`, `StudyExamPlan`, and `StudyDocument` workload for `req.userId`.
- `attachments`: optional array (`<= 3` files, `<= 6 MB` decoded total) verified by magic bytes (`%PDF-`, PNG, JPEG, WEBP) or non-binary text/code extensions (`MAX_TEXT_CHARS = 60,000`). Not persisted after request (`400` / `413` / `415` `BAD_ATTACHMENT`).
- `stream`: when `true`, streams SSE `delta` (`{ "text" }`), `done` (`{ "chatId", "title", "updatedAt", "incomplete", "incompleteReason", "finishReason", "continuations" }`), or `error` (`{ "error", "code" }`).
- **Context & storage:** Loads up to `24` latest messages (`CONTEXT_MESSAGES`) unless recall keywords switch the lookup to full saved history (`MAX_CHAT_MESSAGES = 200`, `MAX_CHATS = 100` oldest pruned). Automatically fails over immediately on `429`/upstream errors across ordered `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`, and `GEMINI_FALLBACK_MODEL` (with per-model `429` cooldown caching and Gemini 4 `thinkingConfig.thinkingLevel` normalization) plus continuation (`maxContinuations`).
- **Non-streaming 200:** `{ "text", "chatId", "title", "updatedAt", "incomplete", "incompleteReason", "finishReason", "continuations" }`.
- **Errors:** `400 BAD_REQUEST` / `BAD_ATTACHMENT`, `404 CHAT_NOT_FOUND`, `413 MESSAGE_TOO_LONG` / `BAD_ATTACHMENT`, `415 BAD_ATTACHMENT`, `429 RATE_LIMIT` / `DAILY_LIMIT`, `500 AI_CONFIG` / `SERVER_ERROR`, `502 AI_ERROR`, `503 AI_BUSY`.

### `GET /api/chats`
Requires login. Returns `{ "chats": [{ "id", "title", "updatedAt" }] }` sorted newest first (up to 100).

### `GET /api/chats/:id`
Requires login. Validates 24-hex ObjectId (`404` if invalid/missing/unowned) and returns `{ "chat": { "id", "title", "updatedAt", "messages": [{ "role", "content", "incomplete?", "incompleteReason?", "ts" }] } }`.

### `DELETE /api/chats/:id`
Requires login. Deletes owned chat and returns `{ "ok": true }` (`404` if invalid hex ID).

### `POST /api/complete`
Requires login + `aiLimiter` + `aiDailyLimiter`. Single-shot completion used by Action Mode, Day Derailed, insights fallback, and note summaries (not persisted).
- **Body:** `{ "prompt": string, "system": string?, "task"?: string }` (`prompt` required non-empty string -> `400` if missing; sliced server-side to `12,000` chars prompt / `8,000` chars system; optional `task` hint such as `"action_mode"`, `"day_derailed"`, `"plan_day"`, `"summary"`, or `"task_breakdown"` selects the matching AI model route and token budget).
- **200:** `{ "text": "...", "incomplete": boolean, "finishReason": "..." }`.

### `POST /api/insights`
Requires login + `aiLimiter` + `aiDailyLimiter`. Sets `Cache-Control: private, no-store`. Builds a strictly time-scoped, user-isolated (`req.userId`) workspace + Study Studio snapshot (`today`, Mon–Sun `this week`, `all-time lifetime`, complete pending habits/lectures, and live streaks), generates a grounded 1–2 sentence Live Insight via Gemini, validates factual invariants with a single automatic self-correction retry, and falls back cleanly if needed.
- **Body:** `{ "workspaceState"?: object, "accountEmail"?: string, "userId"?: string, "timeZone"?: string, "todayKey"?: string, "nowMs"?: number, "focusConfigMinutes"?: number, "allowCache"?: boolean, "forceRefresh"?: boolean }` (`403` on `userId` mismatch, `409 ACCOUNT_MISMATCH` on `accountEmail` mismatch; `allowCache: true` reuses a 90s server-side cache when workspace/study counts are unchanged unless `forceRefresh: true`).
- **200:** `{ "text": "...", "insight": "...", "generatedAt": ISOString, "validated": true, "fallbackUsed": boolean, "validationReasons"?: string[], "contextSummary": object }`.

### `POST /api/image`
Requires login + `imageLimiter` (`6/min`) + `imageDailyLimiter` (`40/day`). Proxies text-to-image generation through Cloudflare Workers AI (default `@cf/black-forest-labs/flux-1-schnell`) without exposing credentials to the browser. Only lightweight text summary markers are persisted to MongoDB `Chat` history (base64 image payloads are never stored in `Chat` or `UserState`).
- **Body:** `{ "prompt": string (1–2048 chars), "chatId"?: 24-hex ObjectId, "steps"?: integer (1–8), "seed"?: integer >= 0 }`.
- **200:** `{ "ok": true, "dataUrl": "data:image/jpeg;base64,...", "mimeType", "model", "steps", "prompt", "chatId", "title"?, "updatedAt"? }`.
- **Errors:** `400 BAD_PROMPT` / `BAD_CHAT` / `BAD_STEPS` / `BAD_SEED` / `IMAGE_REJECTED`, `404 CHAT_NOT_FOUND`, `413 PROMPT_TOO_LONG`, `429 IMAGE_RATE_LIMIT` / `IMAGE_DAILY_LIMIT`, `502 IMAGE_AUTH` / `IMAGE_UPSTREAM`, `503 IMAGE_NOT_CONFIGURED`, `504 IMAGE_TIMEOUT`.

---

## Push Reminders

### `GET /api/push/config`
No login required (`Cache-Control: no-store`). Returns `{ "enabled": boolean, "publicKey": string }`.

### `GET /api/push/preferences` and `PUT /api/push/preferences`
Requires login. `GET` returns `{ "reminderTime": "09:00", "enabled": true, "timeZone": "Asia/Kolkata" }`. `PUT` validates `reminderTime` (`^([01]\d|2[0-3]):[0-5]\d$`), boolean `enabled`, and valid IANA `timeZone` (`<= 64` chars), requiring at least one field (`400` otherwise); returns `{ "ok": true, "reminderTime", "enabled", "timeZone" }`.

### `POST /api/push/subscribe` and `DELETE /api/push/subscribe`
Requires login.
- `POST` validates `{ "subscription": { "endpoint", "keys": { "p256dh", "auth" } } }` (`https:` URL `<= 2048` chars on known FCM, Mozilla, Windows, or Apple push hosts; 65-byte P-256 key and `>= 16`-byte auth secret), returning `400` on invalid input, `503 PUSH_NOT_CONFIGURED` if VAPID keys are unset, or `{ "ok": true }`.
- `DELETE` expects `{ "endpoint": string }` (`400` if non-string) and returns `{ "ok": true }`.

### `POST /api/push/test`
Requires login. Sends encrypted Web Push test alert; returns `503 PUSH_NOT_CONFIGURED`, `404` if no subscriptions, `502` if delivery failed across all subscriptions, or `200 { "ok": true, "delivered": number }`.

---

## Study Studio (`/api/study`)

All `/api/study/*` routes except `/calendar/callback` require login and scope all DB queries strictly by `req.userId`.

### Documents & Tutor (`lib/study.js`)

#### `GET /api/study/docs`
Returns `{ "docs": [{ "id", "title", "subject", "fileName", "kind", "size", "pages", "chunkCount", "truncated", "createdAt" }], "usage": { "docs", "chunks", "maxDocs": 20, "maxChunks": 1500, "maxFileMB": 4 } }`.

#### `POST /api/study/docs`
Requires login + `studyUploadLimiter` (`12/hr`) + `6 MB` body parser. Body: `{ "name", "data": "<base64>", "title"?, "subject"? }`. Sniffs `%PDF-` or UTF-8 `.txt`/`.md`/`.markdown` up to 4 MB / 300 PDF pages / 600,000 chars and splits into chunks (`<= 1,200` chars). Original bytes are not stored.
- **201:** `{ "doc": { ... } }`
- **Errors:** `400 BAD_DOCUMENT`, `403 STUDY_QUOTA` (20 docs or 1,500 chunks), `409 DOC_DUPLICATE`, `413 BAD_DOCUMENT`, `415 BAD_DOCUMENT`, `422 BAD_DOCUMENT` (scanned/unreadable PDF), `429 RATE_LIMIT`, `503 STUDY_BUSY` (concurrent upload in progress).

#### `DELETE /api/study/docs/:id`
Deletes document chunks, linked `StudyReview` items, and document record; returns `{ "ok": true }` or `404 NOT_FOUND`.

#### `POST /api/study/ask`
Requires `aiLimiter` + `aiDailyLimiter`. Body: `{ "question": string (2–600 chars), "docId"?, "history"?: [{ "role", "content" }] }` (`history` capped to 6 turns). Scopes `<= 66` chunks send full material (`mode: "full"`); larger scopes search MongoDB text index with up to 1 keyword-expansion call (`mode: "search"`).
- **200:** `{ "found": true, "answer", "sources": [{ "n", "title", "page", "heading", "section", "snippet", "excerpt" }], "mode": "full" | "search" }` or `{ "found": false, "answer", "sources": [] }`.
- **Errors:** `400 BAD_REQUEST`, `404 NOT_FOUND`, AI rate/upstream errors.

#### `POST /api/study/quiz` and `POST /api/study/flashcards`
Requires `aiLimiter` + `aiDailyLimiter`. Body: `{ "count"?, "level"? ("easy"|"medium"|"hard"), "docId"?, "topic"? }`.
- `/quiz`: clamps `count` `3..10` (default `5`), shuffles 4-option MCQs, returns `{ "level", "questions": [{ "question", "options", "answer", "explanation", "source" }] }`.
- `/flashcards`: clamps `count` `5..20` (default `10`), returns `{ "cards": [{ "front", "back", "source" }] }`.
- **Errors:** `400 NO_CONTEXT` (`< 300` chars material), `404 NO_CONTEXT` / `NOT_FOUND`, `502 AI_ERROR`.

### Mindmaps (`lib/server/study-mindmap.js`)

#### `GET /api/study/mindmaps`
Lists up to `40` saved mindmaps newest first: `{ "mindmaps": [{ "id", "title", "topic", "sourceTitle", "documentId", "nodeCount", "updatedAt" }] }`.

#### `GET /api/study/mindmaps/:id`
Returns `{ "mindmap": { ...summary, "root": { "id", "label", "summary"?, "sourceRef"?, "children": [...] } } }`, or `404`.

#### `POST /api/study/mindmaps/generate`
Requires `aiLimiter` + `aiDailyLimiter`. Body: `{ "docId"?, "topic"? }`. Searches top 14 topic chunks or samples 24 chunks (`>= 300` chars) to generate an unsaved draft tree (`MAX_NODES = 65`, `MAX_DEPTH = 4`, `MAX_CHILDREN_PER_NODE = 8`).
- **200:** `{ "draft": { "title", "topic", "sourceTitle", "documentId", "nodeCount", "root" } }` · **Errors:** `400 NO_CONTEXT`, `404 NO_CONTEXT` / `NOT_FOUND`, `502 AI_ERROR`.

#### `POST /api/study/mindmaps`
Saves a normalized mindmap (`MAX_MINDMAPS = 40` -> `409`). Body: `{ "title"?, "root", "topic"?, "sourceTitle"?, "documentId"? }` (`title` `>= 2` chars).
- **201:** `{ "mindmap": { ...summary, "root" } }` · **Errors:** `400`, `404`, `409`.

#### `PUT /api/study/mindmaps/:id`
Updates `title`, `root`, and/or `topic` (`400` / `404`). Returns `{ "mindmap": { ...summary, "root" } }`.

#### `DELETE /api/study/mindmaps/:id`
Deletes mindmap and returns `{ "ok": boolean }` (`404` if invalid hex ID).

### Spaced Revision & Exam Planner (`lib/server/study-planner.js`)

#### `GET /api/study/reviews`
Lists up to 300 review items ordered by `dueAt`: `{ "items": [{ "id", "topic", "prompt", "answer", "dueAt", "intervalDays", "repetitions", "lastRating", "lastReviewedAt", "documentId", "sourcePage" }], "due": number, "total": number, "nextDueAt": date | null }`.

#### `POST /api/study/reviews`
Body: `{ "topic" (2–120 chars), "documentId"?, "prompt"?, "answer"?, "sourcePage"? }`. Deduplicates `{ userId, topic, documentId }` or enforces 500-item quota (`403`).
- **201:** `{ "id", "topic", "dueAt", "updated"?: true }` · **Errors:** `400`, `403`, `404`.

#### `POST /api/study/reviews/:id/rate`
Body: `{ "rating": "again" | "hard" | "good", "timeZone"? }`. Schedules next due timestamp at local start-of-day (`again` 1d, `hard` 1–3d, `good` `[1, 3, 7, 14, 30]`d).
- **200:** `{ "ok": true, "dueAt", "dueDateKey", "intervalDays", "repetitions", "lastRating" }` · **Errors:** `400`, `404`.

#### `DELETE /api/study/reviews/:id`
Returns `{ "ok": boolean }` (`404` if invalid ID).

#### `GET /api/study/plans`
Lists exam plans sorted by `examDate`: `{ "plans": [{ "id", "title", "subject", "examDate", "dailyMinutes", "studyTime", "timeZone", "topics", "completedTopics" }] }`.

#### `POST /api/study/plans`
Body: `{ "title" (>= 2 chars), "subject"?, "examDate", "dailyMinutes"? (clamped 10–600, default 60), "studyTime"? (HH:MM, default "18:00"), "timeZone"?, "topics" (1–80 non-empty items) }`. Rejects past dates (`< now - 1 day`) with `400`.
- **201:** `{ "id" }`.

#### `GET /api/study/plans/:id/schedule`
Query params: `tz?`, `startTime?`. Returns `{ "planId", "title", "timeZone", "startTime", "blocks", "googleCalendarUrl" }` or `404`.

#### `GET /api/study/plans/:id/calendar.ics`
Query params: `tz?`, `startTime?`. Returns `Content-Type: text/calendar; charset=utf-8` attachment (`{slug}-revision.ics`) or `404`.

#### `PATCH /api/study/plans/:id/topics/:index`
Toggles completion status of topic at integer `index` and returns `{ "ok": true, "completedTopics": string[] }` (`404` if plan or index missing).

#### `POST /api/study/plans/:id/calendar/sync`
Syncs scheduled blocks into Google Calendar (`privateExtendedProperty: nexosPlanId`), deleting stale orphaned events (`{ "ok": true, "sessions", "created", "updated", "deleted" }`). Returns `409 CALENDAR_NOT_CONNECTED`, `503 CALENDAR_NOT_CONFIGURED`, `401`, `404`, or `502`.

#### `DELETE /api/study/plans/:id`
Deletes the exam plan (and attempts Google Calendar cleanup if connected) and returns `{ "ok": true }`, or `404`.

### Google Calendar OAuth (`lib/server/study-planner.js`)

#### `GET /api/study/calendar/status`
Requires login (`Cache-Control: private, no-store`). Returns `{ "connected": boolean, "configured": boolean }`.

#### `GET /api/study/calendar/connect`
Requires login. Returns `{ "url": "<Google OAuth consent URL>" }` with 10-minute signed JWT `state` (`503 CALENDAR_NOT_CONFIGURED` / `500` if misconfigured).

#### `GET /api/study/calendar/callback`
Public OAuth redirect callback (`req.query.state`, `req.query.code`, or `req.query.error`). Encrypts and persists refresh token in `StudyCalendarConnection` and redirects to `/?study=revision&calendar=connected` (or `calendar=cancelled`), returning `400` / `500` / `503` on failure.

#### `DELETE /api/study/calendar/connection`
Requires login. Removes stored `StudyCalendarConnection` and returns `{ "ok": true }`.
