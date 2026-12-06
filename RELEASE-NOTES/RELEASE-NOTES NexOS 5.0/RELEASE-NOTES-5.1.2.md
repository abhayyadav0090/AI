# NexOS 5.1.2 — Analytics, Mobile UX & Alignment Polish

**Release type:** Focused reliability, responsiveness & visual polish release

NexOS 5.1.2 resolves Analytics chart loading and offline fallback issues, standardizes rounded dropdown control alignment across themes, fixes Settings Control Center icon and onboarding hint placement, eliminates mobile horizontal clipping at 375px while preserving 32px touch targets, and incorporates the Enterprise CSS `line-clamp` compatibility fix.

## Classic & Enterprise Analytics reliability

- **Non-flashing loading state (`public/app.js`, `public/style.css`):** `renderAnalytics()` in Classic no longer renders the `"Charts could not load. Check your connection and refresh."` error message synchronously before `ensureClassicChartLibrary()` settles; instead it shows a calm loading placeholder (`Loading chart…`) until `Chart.js` loads or genuinely fails.
- **Load timeout & clean retries (`public/app.js`, `public/index-redesign.html`):** Both `ensureClassicChartLibrary()` and `ensureEnterpriseChartLibrary()` guard external CDN loads with a 7-second timeout alongside error handlers that reset `classicChartLoadPromise = null; resolve(false)` and `enterpriseChartLoadPromise = null; resolve(false)` so retrying Analytics always starts fresh.
- **Visual offline fallback (`public/app.js`, `public/style.css`):** When `Chart.js` is unavailable, `renderClassicOfflineCharts()` renders pure-CSS bar charts for focus minutes and task completion velocity plus color-coded task stage breakdown bars alongside `.chart-unavailable` and `.offline-chart-stat` summaries.

## Rounded `<select>` dropdown alignment

- **Vertically centered pill controls (`public/design.css`, `public/style.css`, `public/index-redesign.html`):** Updated Classic `select.select-inline` / `select.modal-input` (across Google Soft, Apple Glass, and default styles) and Enterprise topbar `.density-dropdown` to use `appearance: none`, matched `height`/`line-height` (`40px`/`38px` in Classic; `32px`/`30px` in Enterprise), symmetric `0px` top/bottom padding, dark/light option readability, and crisp centered SVG chevrons.

## Settings search icon & contextual hint fixes

- **Search icon & clear-button centering (`public/style.css`):** Centered `.settings-search-wrap .ic`, `#profile-modal .settings-search-wrap .ic`, and `.classic-settings-clear-btn` vertically (`top: 50%; transform: translateY(-50%)`) inside the 40px search box.
- **Non-overlapping inline Settings hints (`public/onboarding.js`, `public/app.js`, `public/index-redesign.html`):**
  - Lowered fixed `.nex-hint-pill` to `z-index: 2400` (below modal backdrops at `2600`) and suppressed fixed hints whenever modal dialogs are open.
  - Rendered the `settings-search` hint inline (`.nex-hint-pill.is-inline`) inside `#classic-settings-toolbar` (Classic) and `#ent-settings-main` (Enterprise) so Settings controls (`Choose Workspace Profile`, `Guided Product Tour`, navigation buttons, and mobile controls) are never covered.
  - Dismissed transient modal-scoped hints cleanly across Classic/Enterprise Settings open, close, Escape, tour launch, and Welcome flows.

## Mobile `375px` layout & compatibility polish

- **Zero horizontal clipping at `375px` (`public/style.css`, `public/design.css`, `public/index-redesign.html`):** Switched Classic Home `.chip-row`, Kanban stage tabs (`#classic-kanban-stage-tabs`), `.kanban-filter-pills`, Enterprise `.quick-action-strip`, `#ent-kanban-stage-tabs`, and `.kanban-filter-group` to wrapping flex containers (`flex-wrap: wrap; overflow: visible`) with tightened above-the-fold spacing while keeping minimum `32px` touch targets and preserving priority card visibility within Horizon thresholds.
- **Standard `line-clamp` compatibility (`public/index-redesign.html`):** Preserved standard `line-clamp: 2` alongside `-webkit-line-clamp: 2` in `.habit-name-text` (`462ffb9`).

## Version & cache alignment

- Package version (`package.json`, `package-lock.json`), Docker label (`com.nexos.version`): `5.1.2`
- Versioned static asset queries across HTML and Service Worker: `?v=5.1.2`
- Service Worker shell cache namespace (`public/sw.js`): `nexos-shell-v50`

## Verification

- Added regression assertions across `scripts/test-product-polish-470.js`, `scripts/test-welcome-nav-490.js`, `scripts/test-horizon-500.js`, and aligned 5.1.2 version/SW assertions across the release suite.
- Complete `npm.cmd test` suite (18 syntax checks + 59 test scripts) and `git diff --check` verified passing.
