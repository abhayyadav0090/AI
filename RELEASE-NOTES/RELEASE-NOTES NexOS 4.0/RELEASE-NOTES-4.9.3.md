# NexOS 4.9.3 — Project Polish & Smooth Experience

**Release version:** 4.9.3
**Release date:** 2026-11-29

NexOS 4.9.3 (**Project Polish**) refines day-to-day smoothness, deterministic navigation history, responsive Settings ergonomics, accessible appearance controls, and cross-module reliability across Classic (`/`, `/classic`) and Enterprise (`/enterprise`) shells without redesigning layouts or dropping existing functionality.

## 1. Deterministic Recent Navigation (`public/adaptive.js`, `server.js`, `public/app.js`, `public/index-redesign.html`)
- **True empty default & zero placeholder injection:** Changed `buildDefaults()`, `sanitizePrefs()`, and `sanitizeServerAdaptivePrefs()` so new or cleared navigation history starts empty (`recent: []`) instead of manufacturing `'dashboard'` fallback entries.
- **Strict view validation & no `'dashboard'` coercion:** Added `resolveValidViewId()` so unknown/invalid view IDs are rejected by `recordVisit()` rather than coerced to `'dashboard'`, while still supporting Classic `'pomodoro'` -> `'focus'` mapping.
- **Shared 3-item visible limit with full 9-view history:** Retained up to `RECENT_HISTORY_LIMIT = 9` raw navigation entries while computing visible sidebar items through `getVisibleRecent()` (`RECENT_VISIBLE_LIMIT = 3`), so visiting pinned views (`kanban`, `notes`, `dashboard`), opening **Study Studio**, or landing on startup destinations (with `{ skipRecent: true }`) no longer shrinks or shifts the visible Recent list unpredictably.
- **Fixed slot pools & empty state:** Updated `#ent-nav-recent` and `#classic-nav-recent` to render an explicit `No recent views yet` empty state when empty, keep a non-growing 3-button slot pool during repeated navigation, and clear hidden slot attributes/handlers cleanly.
- **Cross-shell & reload synchronization:** Added `navigation.recentUpdatedAt` (`mergePrefsWithDevice()`, `mergeClassicWorkspace()`, `adoptMergedIntoState()`, `storage` event listeners) so Recent history syncs across Classic, Enterprise, browser tabs, and reloads without disturbing `updatedAt` welcome/reset heuristics.

## 2. Settings Control Center Spacing, Hierarchy & Responsive Polish (`public/design.css`, `public/style.css`, `public/index.html`, `public/index-redesign.html`)
- **Unified card padding in Classic Settings:** Fixed `html[data-design] .profile-section` and `details.profile-section.ps-fold` where `padding: 16px 0` / `padding: 0` left collapsible Settings cards without horizontal inset; unified all panels onto padded rounded card geometry (`18px 20px` desktop, `14px 16px` mobile).
- **Soft/Glass preview & mobile control polish:** Exposed `.dp-apple` preview swatches while Soft design is active, styled pressed `[aria-pressed="true"]` pin/navigation action buttons, prevented `.seg.seg-wide` clipping below `560px` via wrapped pill buttons, and aligned `.settings-save-pill`.
- **Enterprise Settings layout & mobile clarity:** Prevented `@media (max-width: 992px)` from hiding `#ent-settings-save-status` (via `.ent-settings-save-pill`), hid redundant empty single-category subheadings cleanly, centered `.ent-settings-search-clear`, enabled smooth wrapping in `.ent-appearance-preview`, and kept header actions readable down to `320px`.
- **Hint pill stacking:** Raised `.nex-hint-pill` `z-index` (`2800`) so Settings-triggered contextual hints remain legible and interactive above open modal backdrops (`2600`).

## 3. Classic Accent Emphasis & Accessible Theme Tokens (`public/design.css`, `public/style.css`, `public/app.js`, `public/index.html`, `public/index-redesign.html`)
- **Root-cause inheritance fix:** Scoped `[data-accent="cobalt|emerald|violet|amber"]` tokens onto both `body` (`html[data-design][data-accent="..."] body` and `body.light-theme`) and `html` so page theme definitions no longer shadow Accent Emphasis tokens across Google Soft (Light/Dark) and Apple Glass (Light/Dark).
- **WCAG-verified contrast & SVG/Chart synchronization:** Tuned dark and light `--accent`, `--accent-fill`, `--accent-container`, `--on-accent`, `--on-accent-container`, and `--hero-grad` tokens (including Apple Glass primary buttons using `var(--on-accent)` and Daylight light-mode accents in Enterprise), added a live preview accent pill, and added `syncClassicThemeAccentTokens()` so `#ringGrad` / `#miniGrad` SVG stops and Analytics charts update immediately and persist across reloads and design/theme switches.

## 4. Autonomous Module Bug Fixes & UX Polish
- **Smart Notes & Kanban filter isolation (`public/app.js`):** Scoped `filterNotes()` and Command Center `onOpenNote` to `#view-notes .notes-filter .filter-btn` so filtering notes no longer clears active filters in Kanban.
- **Kanban modal & drag cleanup (`public/app.js`):** Cleared `editingTaskId` after `saveTaskModal()`, cleared `dragId` in `dragEnd()`, and gated document `dragover` highlight clearing when no Kanban drag is active.
- **Classic live NexAI Continue parity (`public/app.js`):** Synced final streamed `data.text` and forwarded `{ incomplete, incompleteReason }` into `attachNexChatTasks()` during live `sendMessage()` so truncated replies immediately offer the `Continue` bar without requiring reload.
- **Undo idempotency & Trash preservation (`public/ui.js`, `public/app.js`, `public/index-redesign.html`):** Guarded Classic and Enterprise toast Undo buttons against double-clicks during fade-out, added duplicate-ID guards to Classic task/habit/note Undo callbacks, and preserved habit `goal`, `remindAt`, and `archived` metadata when deleting into Enterprise Trash.
- **Recovery merge improvements (`public/recover.html`):** Updated `mergeWorkspaceBackups()` so non-null/newer `adaptivePrefs` (including `recentUpdatedAt`) are preserved rather than overwritten by `null`, and recalculated today's `pomodoroStats` across merged logs.
- **Reduced-motion compliance (`public/design.css`, `public/app.js`, `public/ui.js`, `public/index-redesign.html`):** Respected `[data-reduced-motion="1"]` and `prefers-reduced-motion: reduce` across smooth scroll helpers, `design.css` overrides, and Enterprise confetti celebrations.

## 5. Verification & Release Packaging
- Updated `package.json`, `package-lock.json`, `docker-compose.yml`, HTML asset queries (`?v=4.9.3`), Service Worker cache (`CACHE = 'nexos-shell-v43'`), `README.md`, and release-aligned test assertions while preserving `public/contact.html` background styling.
- Added `scripts/test-polish-493.js` and ran complete `npm test` covering unit logic, schema validation, real Chromium CDP workflows across 9 viewports (`1920x1080` through `320x700`), WCAG contrast checks, and regression suites.
