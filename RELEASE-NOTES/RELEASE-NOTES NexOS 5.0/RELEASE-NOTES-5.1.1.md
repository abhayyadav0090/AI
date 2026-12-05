# NexOS 5.1.1 — Habits Data View Refinement

**Release type:** Focused UI/UX refinement

NexOS 5.1.1 improves the habit information area in both Classic and Enterprise without changing how habits are stored or calculated.

## Habit row readability

- Long habit names can wrap onto two lines instead of being cut off after a few characters.
- The desktop habit-information column has more room, while the seven-day check-in grid remains aligned.
- Edit and history/detail actions are grouped separately from the habit title and statistics.

## Clearer habit performance

- Current streak and best streak are shown as distinct values.
- Weekly-goal habits retain their current-week progress indicator.
- The last-30-days completion percentage is paired with a compact progress rail.
- Total check-ins are explicitly labeled as all-time totals, not as a last-30-days count.
- The progress rail exposes accessible progressbar labels and values.

## Session-scoped reload restoration & fresh-launch Home

- Classic and Enterprise store the active transient destination in `sessionStorage` (`nexos_session_view_classic_v1` and `nexos_session_view_enterprise_v1`), gated by browser `reload` navigation detection.
- Fresh app launches (opening the URL, launching from an installed PWA icon, opening a new tab, logging out, or reopening after closing the browser/app) always start on **Home**—even if legacy `startupBehavior="last"` or a custom `landingView` is configured—and scrub legacy durable `nexos_last_view_classic_v1` / `nexos_last_view_enterprise_v1` keys.
- Reloading during an active session (including Habits, Focus Studio, and Study Studio) restores the exact active module synchronously inside the `<head>` boot script (`<script data-nexos-boot-script>`) before first paint so the Dashboard never flashes.
- Bumped Service Worker shell precaching to fetch with `{ cache: 'reload' }` during install (`nexos-shell-v49`) and `{ cache: 'no-cache' }` on shell refresh so installed Android PWAs reliably pick up fresh startup scripts.
- First-run quick start and explicit Study revision deep links (`?study=revision`) keep priority, and saved tasks, habits, notes, focus logs, preferences, and auth state remain untouched.

## Reliability & cache hardening

- Added runtime/VM safety guards across Focus session helpers and Classic–Enterprise bridge adapters (`stateLoadedOk`, `NexFocusSession`, `enterpriseFocusSession`, `enterpriseSession`, `loadSampleWorkspaceData`).
- Reconciled cross-device Focus session restoration from `activeFocusSession` (computing remaining duration deterministically even without prior local timer storage) and ensured synthetic/clock-skew completions log the completed Focus session cleanly.
- Updated Enterprise Inline Script validation (`check-enterprise-inline.js`) to explicitly validate `<script data-nexos-boot-script>` in `<head>` alongside the main application script.
- Bumped Service Worker shell namespace to `nexos-shell-v49` so installed PWAs and browsers discard stale `v48` startup scripts.

## Functional preservation

- No changes to the stored habit schema, check-in history, streak calculations, reminder scheduling, pause/resume, ordering, or synchronization.
- Classic and Enterprise use the same read-only statistics renderer from `public/habits.js`.

## Version and cache

- Package version: `5.1.1`
- Versioned static assets: `5.1.1`
- Service Worker shell cache: `nexos-shell-v49`

## Verification

- Added/updated `scripts/test-habit-ui-511.js`, `scripts/test-view-restore-511.js`, and `scripts/test-view-restore-flash-511.js` (including headless Chrome CDP & Service Worker launch-vs-refresh no-flash checks).
- Full `npm test` (77 commands across syntax checks, API/unit suites, and Chrome CDP verification) and live mobile PWA Recents verification should be judged strictly from actual run logs rather than isolated assumptions.
