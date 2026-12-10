# NexOS 5.2.0 — NexAI Multi-Model Failover & Cloudflare Image Generation

**Baseline:** NexOS 5.1.3  
**Release:** NexOS 5.2.0

## Overview

NexOS 5.2.0 expands NexAI in two major directions while preserving zero-cost free-tier hosting:

1. **Ordered Multi-Model Gemini & Gemma Failover (`lib/nexai-providers.js`, `server.js`):** spreads chat, insight, completion, and Study Studio requests across free-tier Google AI Studio quota pools (`gemini-3.5-flash-lite` primary plus `GEMINI_FALLBACK_MODELS` across Gemini and Gemma models) with instant `429`/`404`/`400` failover, per-model cooldown tracking, and automatic request-body normalization.
2. **Cloudflare Workers AI Image Generation (`POST /api/image`):** adds fast, free-tier text-to-image generation powered by `@cf/black-forest-labs/flux-1-schnell` directly inside both Classic and Enterprise NexAI chats, keeping `CF_ACCOUNT_ID` and `CF_API_TOKEN` strictly on the server and storing only lightweight prompt markers in MongoDB.

---

## Key Changes

### 1. Multi-Model Gemini + Gemma Failover & Cooldowns (`lib/nexai-providers.js`, `server.js`)
- Set default `GEMINI_MODEL` to `gemini-3.5-flash-lite` and introduced `GEMINI_FALLBACK_MODELS` with ordered free-tier defaults:
  - `gemini-3.1-flash-lite`, `gemini-4-hydrogen`, `gemini-3.6-flash`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`, `gemini-2.5-flash-lite`, `gemini-2.5-flash`
  - Continues supporting optional legacy `GEMINI_FALLBACK_MODEL` and explicit opt-out via `GEMINI_FALLBACK_MODELS=none`.
- Implemented per-model cooldown tracking (`markModelFailure()`, `getOrderedModels()`, `markModelSuccess()`) honoring `Retry-After` headers and daily-quota patterns so subsequent requests skip cooling models immediately instead of burning latency hitting known `429` or `404` models first.
- Added instant failover on `429`, `404`, `400` (when fallback candidates remain), and `5xx` inside `askGeminiStream` and `askGemini`.
- Added request normalization (`buildGeminiRequestBody()`):
  - Gemini 4 models (`gemini-4-*`) automatically set `generationConfig.thinkingConfig.thinkingLevel` (via `GEMINI_4_THINKING_LEVEL`, default `LOW`) and strip incompatible legacy `thinkingBudget`.
  - Gemma models (`gemma-*`) strip `thinkingConfig` cleanly while preserving `systemInstruction`.

### 2. Cloudflare Workers AI Image Generation (`POST /api/image`, `public/app.js`, `public/index.html`, `public/style.css`, `public/index-redesign.html`)
- Added `generateCloudflareImage()` in `lib/nexai-providers.js` supporting `@cf/black-forest-labs/flux-1-schnell` (configurable `CF_IMAGE_MODEL` and clamped `1`–`8` `CF_IMAGE_STEPS`, default `4`) with strict prompt length validation (`<= 2048` chars), binary + JSON image sniffing, `AbortSignal.timeout(45000)`, and token-safe error handling.
- Added authenticated route `POST /api/image` protected by per-user rate limiters (`6/min`, `40/day`), exposed `imageConfigured` via `GET /api/bootstrap`, and added `'/image'` to `DB_ROUTES` in `server.js`.
- **MongoDB storage discipline:** image chat turns store `/image <prompt>` and a lightweight `Generated image for: "<prompt>"` marker in `Chat` so base64 image payloads never bloat MongoDB documents.
- **Classic & Enterprise UI:**
  - Added image-mode toggle buttons (`#chat-image-mode-btn`, `#ai-image-mode-btn`, `#floating-image-mode-btn`), `/image` / `/imagine` slash command parsing, conservative natural-language image request detection (avoiding false positives on UI/CSS/coding prompts), safe `data:image/*` / `blob:` URL validation, PNG/JPEG download, and one-tap **Regenerate** buttons.

### 3. Enterprise Timeblocking `scheduledHour: null` Bugfix & Fortress Stability (`public/index-redesign.html`, `scripts/test-fortress-480.js`)
- Fixed a subtle JavaScript coercion bug in `renderCalendarTimeline()` and `generateAutoSchedule()` where `scheduledHour: null` evaluated `Number(null)` as `0` (`00:00`), dumping unscheduled tasks into midnight.
- Updated `scripts/test-fortress-480.js` to wait for the deferred `requestAnimationFrame` timeline render before sampling baseline DOM nodes and added a direct regression check confirming unscheduled tasks default to `08:00` rather than `00:00`.

### 4. Configuration, Version Bump & Documentation (`5.2.0`)
- Added `render.env.example` for safe **Render → Environment → Add from .env** imports without overwriting existing secrets (`MONGO_URI`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GEMINI_API_KEY`, `ALLOWED_ORIGINS`).
- Updated `.env.example`, `render.yaml`, `docker-compose.yml`, `package.json`, `package-lock.json`, HTML `?v=5.2.0` query strings, and `public/sw.js` (`CACHE = 'nexos-shell-v52'`).
- Updated [README.md](../../README.md), [API.md](../../mds/API.md), [ARCHITECTURE.md](../../mds/ARCHITECTURE.md), and version-pinning tests (`scripts/test-nexai-image-providers.js` added to `npm test`).
