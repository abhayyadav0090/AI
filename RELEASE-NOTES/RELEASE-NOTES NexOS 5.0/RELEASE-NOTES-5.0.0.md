# NexOS 5.0.0 — Project Horizon (Mobile-First UI/UX & Shell Refinements)

**Release version:** 5.0.0  
**Codename:** Project Horizon  
**Release date:** 2026-11-29

NexOS 5.0.0 (**Project Horizon**) delivers a complete mobile-first UX/UI overhaul across both **Classic** (`/`, `/classic`) and **Enterprise** (`/enterprise`) shells while preserving desktop (`>900px` Classic, `>768px` Enterprise) power-user workflows and existing workspace data.

## 1. Mobile-First Home Hierarchy (`public/index.html`, `public/style.css`, `public/design.css`, `public/app.js`, `public/index-redesign.html`)
- **Above-the-fold priority placement:** Compact greeting + date, quick NexAI prompt box (now including `#ent-mobile-ask-form` in Enterprise Home), a single horizontally scrollable quick-actions strip (zero multi-row wrapping), and a compact 2×2 interactive KPI strip bring **Today's priorities** into immediate view (`~250–320px` below the topbar on `390×844` mobile screens).
- **Collapsible mobile onboarding guide (`public/app.js`, `public/style.css`):** On viewports `<=900px`, `#guide-card` starts compactly collapsed with an explicit toggle while staying expanded on desktop (`>900px`), with breakpoint resize synchronization.
- **Reversible Edit Home & Workspace Sheet (`#classic-horizon-edit-modal`, `#modal-ent-edit-home`):** Moved dashboard layout/preset controls out of permanent mobile Home clutter into a single compact layout bar (`#classic-mobile-edit-home-btn` / `#ent-mobile-edit-home-btn`) that opens a full mobile-ergonomic customization bottom sheet with live preview, `Reset`, reversible `Cancel` (restoring prior presets, widget order/visibility/size, and Pomodoro timer durations), and `Done` persistence.

## 2. Mobile Navigation, Layering & Keyboard Input Safety
- **Crisp 4+1 bottom navigation & active pills (`#bottom-nav`, `#mobile-bottom-nav`):** Updated mobile navigation bar alignment, safe-area inset handling, and clear active destination indicators across Classic and Enterprise.
- **Mobile keyboard & composer safety guard (`mob-keyboard-open`):** Automatically hides the fixed mobile bottom navigation bar and `#fab` when active mobile inputs, search boxes, notes editors, or NexAI chat composers focus (`visualViewport` shrink or mobile composer/input focus) so the viewport stays unobstructed down to `320px`.
- **Clean mobile overlay/drawer stacking:** Scoped Classic `#view-dashboard.active` display rules cleanly so switching to Tasks/Focus/Notes completely hides Dashboard beneath, and raised mobile sidebar drawer/backdrop layers cleanly above bottom controls.

## 3. Intentional Removal of Sidebar `Recent` Clutter (`public/adaptive.js`, `server.js`, `public/index.html`, `public/app.js`, `public/index-redesign.html`)
- **Removed sidebar `Recent` UI & tracking:** Removed `#classic-nav-recent` and `#ent-nav-recent` DOM containers, sidebar empty-state/slot CSS, `recordVisit()` / `getVisibleRecent()` / `RECENT_VISIBLE_LIMIT` / `RECENT_HISTORY_LIMIT` from `public/adaptive.js`, and `navigation.recent` / `navigation.recentUpdatedAt` emission from `server.js`.
- **Zero-breakage legacy migration:** `sanitizePrefs()` and `sanitizeServerAdaptivePrefs()` silently drop any legacy `navigation.recent` or `recentUpdatedAt` payload keys on read/PUT while preserving `pinned`, `order`, `hidden`, `collapsedGroups`, `mobilePrimary`, and `startupBehavior === 'last'` (`nexos_classic_last_view_v1` / `nexos_ent_last_view_v1`), `Ctrl+K` Command Center, Recovery Center (`/recover.html`), and the dashboard Recent Notes widget.

## 4. Mobile Module Ergonomics (`public/style.css`, `public/study.js`, `public/index-redesign.html`, `public/app.js`)
- **Mobile Kanban stage-switcher tabs:** Added single-row stage tabs (`All`, `To Do`, `Progress`, `Review`, `Done` with live task counts) for focused column viewing on mobile (`#classic-kanban-stage-tabs` & `#ent-kanban-stage-tabs`), hiding raw debug `ID:` chips on mobile task cards.
- **Focus, Notes & Study Studio refinements:** Compact mobile Focus ring proportions, forced suppression of `.zen-exit-btn` when `zen-mode` is inactive on Enterprise mobile Focus, `#note-editor` bottom safe-area clearance above mobile bars, properly stacked `.ent-settings-list-row` controls inside Edit Home sheet on narrow screens, and bottom safe-area inset padding (`max(76px, ...)`) in embedded mobile Study Studio (`public/study.js`).

## 5. Release Packaging & Automated Verification
- Bumped version across `package.json`, `package-lock.json`, `docker-compose.yml`, HTML asset `?v=5.0.0` query parameters, Service Worker cache namespace (`nexos-shell-v44`), and `README.md`.
- Added `scripts/test-horizon-500.js` covering unit migration, `PUT /api/state` sanitization, headless Chromium CDP layouts (`320×700`, `360×740`, `390×844`, `768×1024`, `1440×900`) across Classic & Enterprise shells, Edit Home live preview/cancel/commit flows, Kanban mobile stage tabs, `mob-keyboard-open`, Focus/Drawer separation, and complete `npm test` regression coverage.
