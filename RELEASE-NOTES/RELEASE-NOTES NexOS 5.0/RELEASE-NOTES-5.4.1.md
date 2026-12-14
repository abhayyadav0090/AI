# NexOS 5.4.1 — Light Mode & Daylight Polish, Habit Sync & Heatmap Fixes, Scroll Locks & Focus Hover Contrast

## Highlights
- **Classic Light Mode & Enterprise Daylight Overhaul (`public/design.css`, `public/enterprise.css`):**
  - Improved card elevation, borders, surface contrast, and interactive button states across Classic Light and Enterprise Daylight (`[data-theme="apple-light"]`).
  - Fixed Daylight Focus hover contrast bugs where `.pomo-ctrl-btn:hover` overrode `.pomo-play-hero`'s accent background with near-white `--bg-card-hover`, and `[data-theme="apple-light"] .mode-tab-btn:hover` overrode `.mode-tab-btn.active`'s background while keeping white text.
- **Theme-Switch Accent Reset (`lib/frontend/ui.js`, `public/app.js`, `public/enterprise.js`):**
  - Switching themes or design modes automatically resets custom accent overrides back to `'theme'` so theme transitions apply cleanly without stale accent lock-in.
- **Enterprise Habit Sync & Multi-Bug Fixes (`public/enterprise.js`, `public/app.js`, `public/style.css`, `public/enterprise.css`):**
  - **Prevented False Habit Check Reverts:** Deep-cloned `pickShared()` and cloned `checks` in `classicRootToEnterprise()` / `enterpriseToClassicRoot()` so toggling a habit check no longer mutates `enterpriseSession.baseCanon` in place or triggers false `"Updated with changes from another device"` reverts.
  - **Preserved Heatmap Scroll Position:** Kept 52-week `.habit-hm` heatmaps scrolled to the right (today's week) after checking or editing a habit, with `min-width: 0; max-width: 100%; overflow: hidden;` on `.habit-detail` to prevent mobile horizontal overflow.
  - **Colour-Agnostic Missed-Day Cells:** Styled `.hm-miss` cells with neutral diagonal hatching so red and custom-coloured habits remain visually distinct from missed days.
  - **Additional Habit Hardening:** Used weekly-goal-aware `window.NexHabits.stats()` for Enterprise streak calculation, refreshed Analytics charts on check, added `/^\d{4}-\d{2}-\d{2}$/` date guards + `updatedAt` timestamps, and sanitized paused habit IDs/colors.
- **Scrollable 52-Week Overall Heatmap, Scroll Locks & Local Preview Paths:**
  - Made the 52-week Analytics `.heatmap-grid` horizontally scrollable and auto-scrolled to the latest week, added mobile drawer background scroll locks (`openSidebar`/`closeSidebar`, `lockEntDrawerBg`/`unlockEntDrawerBg`), and updated `public/index.html` & `public/enterprise.html` to use relative asset paths.
- **Cache Invalidation:** Bumped Service Worker cache to `nexos-shell-v541` and versioned all HTML/CSS/JS/manifest assets to `?v=5.4.1`.
