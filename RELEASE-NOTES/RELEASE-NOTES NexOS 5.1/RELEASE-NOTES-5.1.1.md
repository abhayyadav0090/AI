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
- Refreshing the page restores the previously selected module, including Study Studio, rather than always opening the Dashboard.
- First-run quick start and explicit Study revision deep links keep priority over the saved view.
- View preferences are optional and guarded; storage failures never block navigation.

## Functional preservation

- No changes to the stored habit schema, check-in history, streak calculations, reminder scheduling, pause/resume, ordering, or synchronization.
- Classic and Enterprise use the same read-only statistics renderer from `public/habits.js`.

## Version and cache

- Package version: `5.1.1`
- Versioned static assets: `5.1.1`
- Service Worker shell cache: `nexos-shell-v47`

## Verification

- Added `scripts/test-habit-ui-511.js` to validate statistics markup, weekly-goal labeling, accessibility attributes, and both UI integrations.
- The new test is included in `npm test`.
- Full-suite execution and real-browser desktop/mobile visual verification must be recorded separately; this release note does not claim those checks have already passed.
