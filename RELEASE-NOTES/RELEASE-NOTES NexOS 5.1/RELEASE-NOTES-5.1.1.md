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

## Last-view restoration

- Classic and Enterprise remember the last selected workspace destination independently in browser-local preferences.
- Refreshing the page restores the previously selected module, including Study Studio, before the default Dashboard can flash.
- First-run quick start and explicit Study revision deep links keep priority over the saved view.
- View preferences are optional and guarded; storage failures never block navigation.

## No-dashboard-flash startup correction

- The earlier restoration path switched to the saved module only after authentication and workspace hydration, so the default Dashboard could appear briefly first.
- Classic and Enterprise now read their separate saved-view preferences in an early document-head bootstrap, before the body is painted.
- Temporary boot styles hide the default Dashboard and reveal the saved module immediately; a DOMContentLoaded handoff sets the real active state and navigation before asynchronous startup continues.
- The post-hydration fallback skips the switch when that same destination is already active, avoiding a second view-entry animation.
- Study Studio displays a short restoring placeholder until its module mounts, then removes the temporary boot state.
- Service Worker shell namespace advanced to `nexos-shell-v48` so clients refresh cached startup code.
- Added `scripts/test-view-restore-flash-511.js` and included it in `npm test`.

## Functional preservation

- No changes to the stored habit schema, check-in history, streak calculations, reminder scheduling, pause/resume, ordering, or synchronization.
- Classic and Enterprise use the same read-only statistics renderer from `public/habits.js`.

## Version and cache

- Package version: `5.1.1`
- Versioned static assets: `5.1.1`
- Service Worker shell cache: `nexos-shell-v48`

## Verification

- Added `scripts/test-habit-ui-511.js` for habit statistics markup and both UI integrations.
- Added `scripts/test-view-restore-511.js` and `scripts/test-view-restore-flash-511.js` for navigation persistence and first-paint restoration.
- All three targeted tests are included in `npm test`.
- The three focused 5.1.1 regression scripts (habit data view, last-view persistence, and no-dashboard-flash startup) passed in an isolated JS harness; changed scripts and inline blocks passed syntax parsing.
- Full native `npm test` and real-browser desktop/mobile visual verification are still pending; the isolated checks are not a substitute for them.
