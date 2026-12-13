# NexOS 5.3.0 — Modular Enterprise Shell, Habit Composer & Custom Colour Picker, 0ms Boot Cache

**Baseline:** NexOS 5.2.1  
**Release:** NexOS 5.3.0

## Overview

NexOS 5.3.0 reorganises the Enterprise UI into a clean three-file modular architecture mirroring Classic, upgrades Habit tracking with a compact single-line composer, since-start analytics, and a custom HSV/EyeDropper colour picker that never closes on interaction, simplifies the Home/Appearance customisation workflow with 0ms local cache hydration, and bumps all cache-busted assets and Service Worker storage to `5.3.0` (`nexos-shell-v53`).

---

## Key Changes

### 1. Clean 3-File Enterprise Modularisation & File Structure Naming (`public/enterprise.html`, `public/enterprise.css`, `public/enterprise.js`, `server.js`, `public/sw.js`)
- Renamed `public/index-redesign.html` to **`public/enterprise.html`** to align symmetrically with `public/index.html`.
- Extracted Enterprise CSS and deferred JS out of HTML into **`public/enterprise.css`** and **`public/enterprise.js`**, keeping only three small synchronous `<head>` / pre-paint boot snippets inline inside `enterprise.html` (<= 4096-char `data-nexos-boot-script` view/appearance restore, appearance sync, and mobile nav order sync) so page loads avoid Dashboard flashes without breaking global initialisation order.
- Preserved `/enterprise`, `/enterprise/`, `/enterprise.html`, `/redesign`, and `/redesign/` routes in `server.js` and added a `301` redirect from legacy `/index-redesign.html` to `/enterprise`.
- Updated `public/sw.js` to precache `/enterprise.css?v=5.3.0` and `/enterprise.js?v=5.3.0` alongside Classic assets, and updated `scripts/check-enterprise-inline.js` to enforce the modular external bundle layout.

---

### 2. Habits 5-Colour Palette, Custom HSV/EyeDropper Colour Picker & Single-Line Composer (`public/habits.js`, `public/style.css`, `public/design.css`, `public/app.js`, `public/enterprise.css`, `public/enterprise.js`)
- **Fixed disappearing colour picker cursor / hue bar / eyedropper bug:** Colour updates now call **`NexHabits.syncPaletteUi()`** to patch active swatches, previews, selects, and live composer indicators surgically in place without rebuilding palette `.innerHTML` mid-interaction.
- **5 Curated Colours + Interactive Custom HSV Popover (`#nexos-habit-color-popover`):** Trimmed `NexHabits.PALETTE` to **5 curated colours** (`#4285F4` Cobalt, `#34A853` Emerald, `#F9AB00` Marigold, `#EA4335` Coral, `#A142F4` Violet) paired with a custom colour wheel trigger that opens a viewport-safe floating picker with:
  - 2D saturation/brightness square (`.nh-cp-sv`) and rainbow hue slider (`.nh-cp-hue`) driven by `PointerEvent` + `setPointerCapture` for reliable mouse & touch dragging.
  - 5 one-tap quick shade chips, editable `#RRGGBB` hex field, and Chromium `window.EyeDropper` screen-sampling pipette button (locked open during sampling).
- **Compact Single-Line Habit Composer:** Unified desktop and mobile creation into `.habit-composer-bar` (`#classic-habit-composer` in Classic and `#ent-habit-composer` inline in Enterprise `#pane-habits`, plus synced edit bars and `#modal-new-habit`): live colour dot + name input + 5 colour dots + custom wheel + compact `✓✓□` preview + colour/goal selector + Add button on one cohesive row on desktop/laptop, wrapping cleanly down to `320px` phones with `32×32px` mobile swatch tap targets (`32px+` accessibility rule).
- **Habit Detail Label & Since-Start Analytics:** Replaced the `▥` character with a clear SVG chart icon + `Stats` / `Hide` button (`NexHabits.detailBtnContent()`), and added `createdKey` tracking so habits display accurate since-start completed/missed metrics and worst missed streaks.

---

### 3. Home Customisation, Classic Accent Dots & 0ms Pre-Network Boot Cache (`public/adaptive.js`, `public/app.js`, `public/index.html`, `public/enterprise.html`, `public/enterprise.js`)
- **Classic Appearance Accents:** Exposed interactive 5-colour accent dots (`#classic-pref-accent`) for Classic Light, Dark, Soft, and Glass themes.
- **0ms Local Boot Cache Hydration & Exit Flushes:** Both Classic (`paintCachedClassicWorkspace`) and Enterprise paint cached Home widget ordering/visibility (`#nexos-adaptive-boot-style`) and custom mobile bottom-nav slots immediately on local cache load before `/api/bootstrap` responds, flushing pending saves on page exit.
- **Simplified Edit Home & Workspace Sheet (`NexAdaptive.layoutPreviewHtml`):** Moved active Dashboard Widgets (titled `Tasks`, `Focus Timer`, `Habits`, `Notes`) to the top with live interactive grid preview tiles and collapsible optional Layout Presets inside `<details>`, fixing `"undefined"` preset descriptions.

---

### 4. Cache Invalidation & Version Bump (`5.3.0`)
- Bumped version strings from `5.2.1` to **`5.3.0`** across `package.json`, `package-lock.json`, `docker-compose.yml`, `render.env.example`, HTML/CSS/JS `?v=5.3.0` query strings, `public/sw.js` (`nexos-shell-v53`), documentation (`README.md`, `mds/API.md`, `mds/ARCHITECTURE.md`), and all version/asset regression scripts.
- Added `scripts/test-habit-analytics.js` and `scripts/test-ux-improvements.js` (covering desktop `1280×800`, `390×844`, and `320×700` viewports, real CDP pointer drag on SV & Hue controls, mocked `EyeDropper`, single-row composer geometry, and Classic + Enterprise parity) to `npm test`.
