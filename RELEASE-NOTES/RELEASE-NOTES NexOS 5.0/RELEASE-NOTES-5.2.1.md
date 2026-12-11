# NexOS 5.2.1 — Task-Based AI Model Routing, Cost Optimisation & Sign-In Defaults

**Baseline:** NexOS 5.2.0  
**Release:** NexOS 5.2.1

## Overview

NexOS 5.2.1 refines NexAI with a centralised task-based model router and cost/latency optimisations, and updates the Sign-In screen hierarchy and new-user defaults.

---

## Key Changes

### 1. Centralised Task-Based AI Model Router (`lib/nexai-providers.js`, `server.js`)
- Added `TASK_PROFILES`, `TASK_TO_PROFILE`, `isCodingPrompt()`, `classifyTask()`, and `selectRouteForTask()`:
  - **`fast_lite`** (`insights`, `study_keywords`, `summary`, `task_breakdown`): prefers fast/lite models (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-2.5-flash-lite`, `gemma-4-26b-a4b-it`) with tight `maxOutputTokens` (`160`–`600`) and `MINIMAL` default `thinkingLevel` on Gemini 4.
  - **`balanced_chat`** (`chat`, `general_complete`): preserves configured `GEMINI_MODEL` / `GEMINI_FALLBACK_MODELS` order with `maxOutputTokens` (`2048` / `1536`) and `LOW` `thinkingLevel`.
  - **`structured_json`** (`action_mode`, `day_derailed`, `plan_day`, `study_quiz`, `study_cards`, `study_mindmap`): excludes Gemma models when Gemini models are available so strict JSON schemas stay reliable.
  - **`reasoning_capable`** (`study_ask`, `document_analysis`, `recall`, `coding`): routes complex Study Studio Q&A, attachments, coding prompts, and `recall` history to `gemini-3.6-flash` / `gemini-4-hydrogen` first, excluding Gemma for binary attachments.
  - **`image_gen`**: routes `/api/image` to Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`).
- Added in-memory per-model and per-route telemetry (`recordModelCall()`, `getProviderMetrics()`, `resetProviderMetrics()`) and logged `route`, `task`, and `fallbackCount` in `[NexAI timing]`.

### 2. Caching & Caller Hints (`server.js`, `lib/study.js`, `lib/study-mindmap.js`, `public/app.js`, `public/derail.js`, `public/index-redesign.html`)
- Added a `90s` in-memory `insightsCache` on `POST /api/insights` when `allowCache: true` and `!forceRefresh` (used by non-interactive Enterprise dashboard refreshes).
- Added optional `task` hints on `POST /api/complete` and Study Studio `askGemini` calls without breaking existing callers.

### 3. Sign-In Hierarchy & New-User Defaults (`public/index.html`, `public/app.js`, `public/ui.js`, `public/style.css`, `public/design.css`, `public/contact.html`, `public/privacy.html`)
- Styled "Sign in with Google" with solid fill (`filled_blue` in light mode, `filled_black` in dark mode) and turned the guest option into a secondary underlined text link (`"Try demo without signing in"`).
- Updated Sign-In copy to highlight cross-device sync and NexAI.
- Set **Glass (`apple`) + Dark (`dark`) + Classic (`/`)** as the default for new users with no saved appearance preference.

### 4. Version Bump & Tests (`5.2.1`)
- Bumped `5.2.0` → `5.2.1` and `nexos-shell-v52` → `nexos-shell-v521` across `package.json`, `package-lock.json`, `docker-compose.yml`, HTML `?v=5.2.1` query strings, `public/sw.js`, documentation, and version-pinning tests.
- Added `scripts/test-nexai-routing.js` to `npm test`.
