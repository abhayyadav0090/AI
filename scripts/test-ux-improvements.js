const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { spawn } = require('child_process');

const H = require('../lib/frontend/habits.js');
require('../lib/frontend/adaptive.js');
const A = globalThis.NexAdaptive;

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function fnvHash(str) {
  let h = 2166136261;
  const s = String(str || '').trim().toLowerCase();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// 1. Unit checks for NexHabits 5-color palette, HSV color math, detail button label & live preview
assert.ok(Array.isArray(H.PALETTE) && H.PALETTE.length === 5, 'NexHabits exposes 5 curated colors');
assert.strictEqual(new Set(H.PALETTE.map((p) => p.hex.toLowerCase())).size, 5, 'All 5 palette colors have unique hex values');
assert.deepStrictEqual(H.hexToRgb('#4285F4'), { r: 66, g: 133, b: 244 }, 'hexToRgb parses Cobalt hex cleanly');
const cobaltHsv = H.rgbToHsv(66, 133, 244);
assert.deepStrictEqual(H.hsvToRgb(cobaltHsv.h, cobaltHsv.s, cobaltHsv.v), { r: 66, g: 133, b: 244 }, 'RGB <-> HSV conversion roundtrips accurately');
assert.strictEqual(H.normHexColor('0f8'), '#00FF88', 'normHexColor normalizes shorthand hex values');
const btnClosed = H.detailBtnContent(false);
const btnOpen = H.detailBtnContent(true);
assert.ok(btnClosed.includes('<svg') && btnClosed.includes('Stats'), 'Habit detail button closed state shows chart icon + Stats');
assert.ok(btnOpen.includes('<svg') && btnOpen.includes('Hide'), 'Habit detail button expanded state shows chart icon + Hide');
assert.ok(!btnClosed.includes('▥') && !btnOpen.includes('▥'), 'Cryptic ▥ glyph removed from habit detail button');

const swatches = H.colorSwatchesHtml('#EC4899', 'testSelect', 'testCustom');
assert.strictEqual((swatches.match(/class="habit-swatch(?:\s|"|')/g) || []).length, 5, 'Swatches HTML renders all 5 curated swatches');
assert.ok(swatches.includes('class="habit-swatch-custom'), 'Swatches HTML includes custom hex color picker trigger');
const previewHtml = H.colorPreviewHtml('#EC4899', '<Injected> & Habit');
assert.ok(previewHtml.toLowerCase().includes('#ec4899') && previewHtml.includes('&lt;Injected&gt; &amp; Habit'), 'Color preview renders active hex and escapes title safely');
const compactPreviewHtml = H.colorPreviewHtml('#EC4899', 'Ignored', { compact: true });
assert.ok(compactPreviewHtml.includes('is-compact') && !compactPreviewHtml.includes('Ignored'), 'Compact composer preview stays single-line without repeating title');

// 2. Unit checks for NexAdaptive.layoutPreviewHtml
assert.strictEqual(typeof A.layoutPreviewHtml, 'function', 'NexAdaptive exports layoutPreviewHtml');
const previewPrefs = {
  workspace: {
    widgets: ['notes', 'tasks', 'pomodoro', 'habits'],
    hiddenWidgets: ['pomodoro'],
    widgetSizes: { notes: 'wide', tasks: 'compact', habits: 'normal' }
  }
};
const labels = { tasks: 'Tasks', pomodoro: 'Focus Timer', habits: 'Habits', notes: 'Notes <Safe>' };
const lp = A.layoutPreviewHtml(previewPrefs, labels, { interactive: true });
assert.ok(lp.includes('data-preview-widget="notes"') && lp.includes('hx-prev-tile wide'), 'Wide widget gets .wide tile class');
assert.ok(lp.includes('data-preview-widget="tasks"') && lp.includes('hx-prev-tile compact'), 'Compact widget gets .compact tile class');
assert.ok(lp.includes('#1') && lp.includes('#2') && lp.includes('#3'), 'Visible tiles show numbered priority ranks');
assert.ok(lp.includes('Notes &lt;Safe&gt;'), 'Layout preview escapes label HTML');
assert.ok(!lp.includes('data-preview-widget="pomodoro"'), 'Hidden widget is excluded from active preview grid');
assert.ok(lp.includes('data-horizon-show="pomodoro"') && lp.includes('+ Show Focus Timer'), 'Hidden bar provides one-tap + Show chip');

// Verify Classic & Enterprise service worker precache covers /enterprise
const swSrc = read('public/sw.js');
assert.ok(swSrc.includes("'/enterprise'") && swSrc.includes("'/enterprise/'"), 'Service Worker precaches /enterprise shell routes');

async function runBrowserChecks() {
  if (process.env.NEXOS_SKIP_BROWSER === '1') return;
  const browserPath = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].filter(Boolean).find((p) => fs.existsSync(p));
  if (!browserPath) return;

  const app = require('../server.js');
  let holdBootstrap = false;
  const heldBootstraps = [];
  const releaseBootstraps = () => {
    holdBootstrap = false;
    while (heldBootstraps.length) {
      const [rq, rs] = heldBootstraps.shift();
      if (!rs.writableEnded && !rq.destroyed) app(rq, rs);
    }
  };
  let bootstrapRespondedDuringHold = 0;
  const srv = http.createServer((req, res) => {
    if (req.url && req.url.startsWith('/api/bootstrap') && holdBootstrap) {
      heldBootstraps.push([req, res]);
      return;
    }
    if (req.url && req.url.startsWith('/api/bootstrap') && holdBootstrap === false) {
      // Normal non-held response
    }
    app(req, res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexos-ux-'));
  const port = 19940 + Math.floor(Math.random() * 500);
  const chrome = spawn(browserPath, [
    '--headless=new', '--no-sandbox', '--disable-gpu',
    '--remote-debugging-port=' + port, '--user-data-dir=' + tmpDir, 'about:blank'
  ], { stdio: 'ignore' });

  let ws = null;
  try {
    for (let i = 0; i < 40; i++) {
      try {
        const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        if (list[0] && list[0].webSocketDebuggerUrl) {
          ws = new WebSocket(list[0].webSocketDebuggerUrl);
          await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    if (!ws) throw new Error('Chrome CDP unavailable');

    let seq = 0;
    const pending = new Map();
    const errors = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params?.exceptionDetails?.text || 'Runtime exception');
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'Eval failed');
      return r.result?.value;
    };
    const waitFor = async (pred, timeout = 8000) => {
      const dead = Date.now() + timeout;
      while (Date.now() < dead) {
        if (await evalJs('!!(' + pred + ')')) return;
        await new Promise((r) => setTimeout(r, 35));
      }
      throw new Error('Timeout waiting for: ' + pred);
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

    // Custom adaptivePrefs stored in user's local device cache
    const email = 'uxcache@nexos.local';
    const userHash = fnvHash(email);
    const adaptiveKey = 'nexos_adaptive_user_' + userHash;
    const cachedAp = {
      version: 1,
      profileId: 'balanced',
      updatedAt: Date.now(),
      navigation: { mobilePrimary: ['notes', 'ai', 'kanban', 'habits'], hiddenNav: [], navOrder: [] },
      workspace: {
        widgets: ['notes', 'tasks', 'pomodoro', 'habits'],
        hiddenWidgets: ['pomodoro'],
        widgetSizes: { notes: 'wide', tasks: 'normal', pomodoro: 'normal', habits: 'compact' },
        taskDensity: 'comfortable',
        startupBehavior: 'home',
        landingView: 'dashboard',
        hideCompleted: false
      }
    };

    // Load origin briefly to seed localStorage
    await send('Page.navigate', { url: base + '/classic' });
    await waitFor('document.readyState === "complete"');
    await evalJs(`(() => {
      localStorage.removeItem('nexos_guest_mode_v1');
      localStorage.setItem('nexos_last_user_v1', ${JSON.stringify(JSON.stringify({ email, name: 'UX Tester' }))});
      localStorage.setItem(${JSON.stringify(adaptiveKey)}, ${JSON.stringify(JSON.stringify(cachedAp))});
    })()`);

    // 3. CLASSIC PRE-NETWORK BOOT CACHE CHECK (/api/bootstrap completely held until Frame-1 check finishes)
    bootstrapRespondedDuringHold = heldBootstraps.length;
    holdBootstrap = true;
    await send('Page.navigate', { url: base + '/classic' });
    await waitFor('document.readyState !== "loading" && document.getElementById("bottom-nav") !== null && document.getElementById("classic-dashboard-widgets") !== null');
    const classicBoot = await evalJs(`(() => {
      const navBtns = Array.from(document.querySelectorAll('#bottom-nav button[data-bnav]'))
        .filter(b => getComputedStyle(b).display !== 'none' && !b.hidden)
        .map(b => b.getAttribute('data-bnav'));
      const bootStyle = document.getElementById('nexos-adaptive-boot-style');
      return {
        navBtns,
        hasBootStyle: !!bootStyle,
        bootCss: bootStyle ? bootStyle.textContent : ''
      };
    })()`);
    assert.deepStrictEqual(classicBoot.navBtns, ['notes', 'ai', 'kanban', 'habits', 'more'], 'Classic bottom bar renders cached mobilePrimary tabs BEFORE /api/bootstrap');
    assert.ok(classicBoot.hasBootStyle && classicBoot.bootCss.includes('data-widget="pomodoro"') && classicBoot.bootCss.includes('display:none!important'), 'Classic boot style pre-hides cached hidden widget at 0ms');
    assert.ok(classicBoot.bootCss.includes('data-widget="notes"') && classicBoot.bootCss.includes('grid-column:1 / -1'), 'Classic boot style pre-applies wide layout at 0ms');
    releaseBootstraps();

    // Unload Classic before seeding so in-flight Classic scripts cannot clear localStorage on 401
    await send('Page.navigate', { url: base + '/contact.html' });
    await waitFor('document.readyState === "complete"');
    await evalJs(`(() => {
      localStorage.removeItem('nexos_guest_mode_v1');
      localStorage.setItem('nexos_last_user_v1', ${JSON.stringify(JSON.stringify({ email, name: 'UX Tester' }))});
      localStorage.setItem(${JSON.stringify(adaptiveKey)}, ${JSON.stringify(JSON.stringify(cachedAp))});
    })()`);

    // 4. ENTERPRISE PRE-NETWORK BOOT CACHE CHECK (/api/bootstrap completely held until Frame-1 check finishes)
    holdBootstrap = true;
    await send('Page.navigate', { url: base + '/enterprise' });
    await waitFor('document.readyState !== "loading" && document.getElementById("mobile-bottom-nav") !== null && document.getElementById("ent-dashboard-grid") !== null');
    const entBoot = await evalJs(`(() => {
      const navBtns = Array.from(document.querySelectorAll('#mobile-bottom-nav .mob-nav-item[data-view]'))
        .filter(b => getComputedStyle(b).display !== 'none')
        .sort((a, b) => (parseInt(getComputedStyle(a).order || '0', 10) || 0) - (parseInt(getComputedStyle(b).order || '0', 10) || 0))
        .map(b => b.getAttribute('data-view'));
      const bootStyle = document.getElementById('nexos-adaptive-boot-style');
      return {
        navBtns,
        hasBootStyle: !!bootStyle,
        bootCss: bootStyle ? bootStyle.textContent : ''
      };
    })()`);
    assert.deepStrictEqual(entBoot.navBtns, ['notes', 'ai', 'kanban', 'habits', 'more'], 'Enterprise mobile bottom bar renders cached mobilePrimary tabs BEFORE /api/bootstrap');
    assert.ok(entBoot.hasBootStyle && entBoot.bootCss.includes('data-widget="pomodoro"') && entBoot.bootCss.includes('display:none!important'), 'Enterprise boot style pre-hides cached hidden widget BEFORE /api/bootstrap');
    assert.ok(entBoot.bootCss.includes('data-widget="notes"') && entBoot.bootCss.includes('grid-column:1 / -1'), 'Enterprise boot style pre-applies wide layout BEFORE /api/bootstrap');
    releaseBootstraps();

    // Helper for real mouse click & drag interactions in CDP
    const mouseClick = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    const mouseDrag = async (x1, y1, x2, y2, steps = 4) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1, button: 'none' });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
      for (let i = 1; i <= steps; i++) {
        const ix = x1 + ((x2 - x1) * i) / steps;
        const iy = y1 + ((y2 - y1) * i) / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ix, y: iy, button: 'left', buttons: 1 });
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
    };
    const getRect = async (selector) => evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    })()`);

    // 5A. CLASSIC DESKTOP 1280x800: SINGLE-LINE COMPOSER & INTERACTIVE CUSTOM COLOR PICKER
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: base + '/classic' });
    await waitFor('document.readyState === "complete" && typeof startGuest === "function"');
    await evalJs(`(() => {
      localStorage.removeItem('nexos_last_user_v1');
      localStorage.removeItem(${JSON.stringify(adaptiveKey)});
      startGuest();
    })()`);
    await waitFor('document.getElementById("classic-dashboard-widgets") !== null && typeof openClassicHorizonEditModal === "function"');
    await evalJs(`(() => {
      if (typeof finishQuickStart === 'function') finishQuickStart(true);
      switchView('habits');
      window.__eyeCalls = 0;
      window.EyeDropper = class {
        open() {
          window.__eyeCalls++;
          return new Promise((resolve) => setTimeout(() => resolve({ sRGBHex: '#14B8A6' }), 40));
        }
      };
    })()`);
    const classicDesk = await evalJs(`(() => {
      const bar = document.getElementById('classic-habit-composer');
      const input = document.getElementById('new-habit-input');
      const addBtn = bar ? bar.querySelector('.habit-composer-add-btn') : null;
      const barR = bar.getBoundingClientRect();
      const inR = input.getBoundingClientRect();
      const btnR = addBtn.getBoundingClientRect();
      return {
        barH: barR.height,
        inW: inR.width,
        rowDelta: Math.abs(inR.top - btnR.top),
        swatches: document.querySelectorAll('#classic-habit-palette-dock .habit-swatch').length,
        hasCompactPreview: !!document.querySelector('#classic-habit-palette-dock .habit-color-preview.is-compact'),
        overflow: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.ok(classicDesk.barH <= 88, 'Classic desktop Add Habit composer fits compactly on one bar (height=' + classicDesk.barH + ')');
    assert.ok(classicDesk.inW >= 120, 'Classic desktop habit name input keeps comfortable width (width=' + classicDesk.inW + ')');
    assert.ok(classicDesk.rowDelta < 20, 'Classic desktop habit input and Add button align on one row (delta=' + classicDesk.rowDelta + ')');
    assert.strictEqual(classicDesk.swatches, 5, 'Classic Habits renders 5 curated swatches');
    assert.strictEqual(classicDesk.hasCompactPreview, true, 'Classic composer includes compact live check preview');
    assert.strictEqual(classicDesk.overflow, false, 'Classic Habits desktop 1280px has zero horizontal overflow');

    // Open custom popover via real CDP click, test single click, drag on SV box & Hue bar, and EyeDropper without closing
    const customBtnRect = await getRect('#classic-habit-palette-dock .habit-swatch-custom');
    await mouseClick(customBtnRect.cx, customBtnRect.cy);
    await waitFor('document.getElementById("nexos-habit-color-popover") && !document.getElementById("nexos-habit-color-popover").hidden');
    await evalJs('window.__firstSwatchRef = document.querySelector("#classic-habit-palette-dock .habit-swatch");');

    const svRect = await getRect('#nexos-habit-color-popover .nh-cp-sv');
    await mouseClick(svRect.left + svRect.width * 0.72, svRect.top + svRect.height * 0.25);
    const afterSvClick = await evalJs(`(() => {
      const pop = document.getElementById('nexos-habit-color-popover');
      const r = pop.getBoundingClientRect();
      return {
        open: !!pop && !pop.hidden,
        preservedDom: document.querySelector('#classic-habit-palette-dock .habit-swatch') === window.__firstSwatchRef,
        hex: document.getElementById('new-habit-color').value,
        cursorL: pop.querySelector('.nh-cp-cursor').style.left,
        inBounds: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight
      };
    })()`);
    assert.strictEqual(afterSvClick.open, true, 'Single click inside SV field keeps custom color popover open');
    assert.strictEqual(afterSvClick.preservedDom, true, 'Color update never tears down swatch DOM nodes');
    assert.strictEqual(afterSvClick.inBounds, true, 'Color popover stays completely inside desktop viewport');

    await mouseDrag(svRect.left + svRect.width * 0.72, svRect.top + svRect.height * 0.25, svRect.left + svRect.width * 0.22, svRect.top + svRect.height * 0.62, 4);
    const afterSvDrag = await evalJs(`(() => {
      const pop = document.getElementById('nexos-habit-color-popover');
      return {
        open: !!pop && !pop.hidden,
        cursorL: pop.querySelector('.nh-cp-cursor').style.left,
        cursorT: pop.querySelector('.nh-cp-cursor').style.top,
        hex: document.getElementById('new-habit-color').value
      };
    })()`);
    assert.strictEqual(afterSvDrag.open, true, 'Dragging cursor inside SV field keeps popover open');
    assert.notStrictEqual(afterSvDrag.cursorL, afterSvClick.cursorL, 'Dragging across SV field smoothly moves cursor');
    assert.notStrictEqual(afterSvDrag.hex, afterSvClick.hex, 'Dragging across SV field updates selected color live');

    const hueRect = await getRect('#nexos-habit-color-popover .nh-cp-hue');
    const thumbBefore = await evalJs('document.querySelector("#nexos-habit-color-popover .nh-cp-hue-thumb").style.left');
    await mouseDrag(hueRect.left + hueRect.width * 0.12, hueRect.cy, hueRect.left + hueRect.width * 0.68, hueRect.cy, 4);
    const afterHueDrag = await evalJs(`(() => {
      const pop = document.getElementById('nexos-habit-color-popover');
      return {
        open: !!pop && !pop.hidden,
        thumbL: pop.querySelector('.nh-cp-hue-thumb').style.left,
        dotBg: document.getElementById('classic-habit-live-dot').style.background,
        hex: document.getElementById('new-habit-color').value
      };
    })()`);
    assert.strictEqual(afterHueDrag.open, true, 'Dragging hue bar keeps popover open');
    assert.notStrictEqual(afterHueDrag.thumbL, thumbBefore, 'Dragging hue bar moves hue slider thumb');

    const eyeRect = await getRect('#nexos-habit-color-popover .nh-cp-eyedropper');
    assert.ok(eyeRect, 'Chromium EyeDropper button renders in custom picker header');
    await mouseClick(eyeRect.cx, eyeRect.cy);
    await waitFor('window.__eyeCalls === 1 && document.getElementById("new-habit-color").value.toUpperCase() === "#14B8A6"');
    const afterEye = await evalJs('!document.getElementById("nexos-habit-color-popover").hidden');
    assert.strictEqual(afterEye, true, 'EyeDropper keeps custom popover intact while sampling screen pixels');

    const doneRect = await getRect('#nexos-habit-color-popover .nh-cp-done');
    await mouseClick(doneRect.cx, doneRect.cy);
    await waitFor('document.getElementById("nexos-habit-color-popover").hidden === true');

    // 5B. CLASSIC MOBILE 390px & 320px: ZERO OVERFLOW + FULL WORKFLOWS
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await evalJs(`(() => { switchView('dashboard'); })()`);
    const classicLive = await evalJs(`(() => {
      const headings = Array.from(document.querySelectorAll('#classic-dashboard-widgets .widget-header h3')).map(h => h.textContent.trim());
      const accentDots = document.querySelectorAll('#classic-pref-accent .classic-accent-dot').length;

      // Habits: 5 colors, live preview, Stats button toggle, edit bar swatches
      switchView('habits');
      const swatches = document.querySelectorAll('#classic-habit-palette-dock .habit-swatch').length;
      const customPicker = !!document.querySelector('#classic-habit-palette-dock .habit-swatch-custom');
      setClassicHabitColor('#EC4899');
      const previewBorder = document.querySelector('#classic-habit-palette-dock .habit-color-preview .habit-preview-box.checked')?.style?.background || '';
      const selectVal = document.getElementById('new-habit-color').value;
      document.getElementById('new-habit-input').value = 'Read 20 pages';
      addHabit();
      const added = state.habits.find(h => h.name === 'Read 20 pages');
      const detailBtnClosedText = document.querySelector('.habit-detail-btn')?.textContent?.trim() || '';
      const hasLegacyBoxGlyph = document.body.innerText.includes('▥');
      toggleHabitDetail(added.id);
      const detailBtnOpenText = document.querySelector('.habit-detail-btn.active')?.textContent?.trim() || '';
      startEditHabit(added.id);
      const editSwatches = document.querySelectorAll('.habit-edit-bar .habit-swatch').length;
      cancelEditHabit();
      const habitsOverflow = document.documentElement.scrollWidth > window.innerWidth;

      // Edit Home Sheet: Dashboard Widgets first, presets collapsed inside <details>, zero "undefined", preview live
      switchView('dashboard');
      openClassicHorizonEditModal();
      const bodyChildren = Array.from(document.querySelectorAll('#classic-horizon-edit-modal .horizon-sheet-body > *')).map(el => el.tagName.toLowerCase());
      const presetsFold = document.querySelector('#classic-horizon-edit-modal .horizon-presets-fold');
      const modalText = document.getElementById('classic-horizon-edit-modal').textContent || '';
      const tilesBeforeHide = document.querySelectorAll('#classic-horizon-preview-grid .hx-prev-tile').length;
      previewClassicHorizonChange(NexAdaptive.toggleWidgetHidden(getClassicAdaptivePrefs(), 'pomodoro', true));
      const tilesAfterHide = document.querySelectorAll('#classic-horizon-preview-grid .hx-prev-tile').length;
      const showChip = document.querySelector('#classic-horizon-preview-grid [data-horizon-show="pomodoro"]');
      const showChipText = showChip ? showChip.textContent.trim() : '';
      if (showChip) showChip.click();
      const tilesAfterShow = document.querySelectorAll('#classic-horizon-preview-grid .hx-prev-tile').length;
      const editHomeOverflow = document.documentElement.scrollWidth > window.innerWidth;
      closeClassicHorizonEditModal(false);

      return {
        headings, accentDots, swatches, customPicker, previewBorder, selectVal, addedColor: added.color,
        detailBtnClosedText, detailBtnOpenText, hasLegacyBoxGlyph, editSwatches, habitsOverflow,
        bodyChildren, presetsOpen: presetsFold ? presetsFold.open : null,
        hasUndefinedText: modalText.includes('undefined'),
        tilesBeforeHide, tilesAfterHide, showChipText, tilesAfterShow, editHomeOverflow
      };
    })()`);
    assert.deepStrictEqual(classicLive.headings, ['Tasks', 'Focus Timer', 'Habits', 'Notes'], 'Classic Home displays clear widget titles');
    assert.strictEqual(classicLive.accentDots, 5, 'Classic Appearance shows 5 color accent dots');
    assert.strictEqual(classicLive.swatches, 5, 'Classic Habits renders 5 color swatches');
    assert.strictEqual(classicLive.customPicker, true, 'Classic Habits includes custom hex color picker');
    assert.ok(classicLive.selectVal === '#EC4899' && classicLive.addedColor === '#EC4899', 'Classic palette selection syncs select & created habit');
    assert.ok(classicLive.previewBorder.includes('236, 72, 153') || classicLive.previewBorder.toLowerCase().includes('#ec4899'), 'Classic live preview updates check tint to #EC4899');
    assert.ok(classicLive.detailBtnClosedText === 'Stats' && classicLive.detailBtnOpenText === 'Hide', 'Classic habit button toggles cleanly between Stats and Hide');
    assert.strictEqual(classicLive.hasLegacyBoxGlyph, false, 'Classic contains zero ▥ glyphs');
    assert.strictEqual(classicLive.editSwatches, 5, 'Classic habit edit bar includes 5 swatches');
    assert.strictEqual(classicLive.habitsOverflow, false, 'Classic Habits mobile 390px has zero overflow');
    assert.deepStrictEqual(classicLive.bodyChildren, ['section', 'details'], 'Classic Edit Home puts Dashboard Widgets first and Presets inside <details>');
    assert.strictEqual(classicLive.presetsOpen, false, 'Classic Edit Home presets fold starts collapsed');
    assert.strictEqual(classicLive.hasUndefinedText, false, 'Classic Edit Home has zero "undefined" preset descriptions');
    assert.strictEqual(classicLive.tilesBeforeHide, 4);
    assert.strictEqual(classicLive.tilesAfterHide, 3);
    assert.strictEqual(classicLive.showChipText, '+ Show Focus Timer');
    assert.strictEqual(classicLive.tilesAfterShow, 4, 'Clicking + Show chip restores hidden widget live');
    assert.strictEqual(classicLive.editHomeOverflow, false, 'Classic Edit Home mobile 390px has zero overflow');

    // Classic Habits 320px ultra-narrow phone check + popover bounds
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
    await evalJs(`(() => { switchView('habits'); document.querySelector('#classic-habit-palette-dock .habit-swatch-custom').click(); })()`);
    const classic320 = await evalJs(`(() => {
      const pop = document.getElementById('nexos-habit-color-popover');
      const pr = pop.getBoundingClientRect();
      const over = document.documentElement.scrollWidth > window.innerWidth;
      if (typeof NexHabits !== 'undefined') NexHabits.closeColorPicker();
      return { over, popInBounds: pr.left >= 0 && pr.right <= 320 && pr.top >= 0 && pr.bottom <= 700 };
    })()`);
    assert.strictEqual(classic320.over, false, 'Classic Habits mobile 320px has zero horizontal overflow');
    assert.strictEqual(classic320.popInBounds, true, 'Custom color popover fits inside 320px mobile screen without clipping');

    // 6. ENTERPRISE LIVE INTERACTION TESTS (Desktop 1280px Quick Composer + Mobile 390px/320px)
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: base + '/enterprise' });
    await waitFor('document.readyState === "complete" && typeof openEnterpriseEditHomeSheet === "function" && typeof openNewHabitModal === "function" && typeof addEnterpriseQuickHabit === "function"');
    await evalJs(`(() => { switchNexusView('habits'); })()`);
    const entDesk = await evalJs(`(() => {
      const bar = document.getElementById('ent-habit-composer');
      const input = document.getElementById('ent-quick-habit-name');
      const addBtn = bar ? bar.querySelector('.habit-composer-add-btn') : null;
      const barR = bar.getBoundingClientRect();
      const inR = input.getBoundingClientRect();
      const btnR = addBtn.getBoundingClientRect();
      return {
        barH: barR.height,
        inW: inR.width,
        rowDelta: Math.abs(inR.top - btnR.top),
        swatches: document.querySelectorAll('#ent-quick-habit-palette-dock .habit-swatch').length,
        hasCompactPreview: !!document.querySelector('#ent-quick-habit-palette-dock .habit-color-preview.is-compact'),
        overflow: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.ok(entDesk.barH <= 88, 'Enterprise desktop Quick Habit composer fits on one bar (height=' + entDesk.barH + ')');
    assert.ok(entDesk.inW >= 120, 'Enterprise desktop habit input keeps comfortable width');
    assert.ok(entDesk.rowDelta < 20, 'Enterprise desktop habit input and Add button align on one row');
    assert.strictEqual(entDesk.swatches, 5, 'Enterprise Quick Habit composer renders 5 curated swatches');
    assert.strictEqual(entDesk.hasCompactPreview, true, 'Enterprise Quick Habit composer includes compact live preview');
    assert.strictEqual(entDesk.overflow, false, 'Enterprise Habits desktop 1280px has zero overflow');

    // Test real custom picker click & drag in Enterprise inline composer + add habit
    const entCustomRect = await getRect('#ent-quick-habit-palette-dock .habit-swatch-custom');
    await mouseClick(entCustomRect.cx, entCustomRect.cy);
    await waitFor('document.getElementById("nexos-habit-color-popover") && !document.getElementById("nexos-habit-color-popover").hidden');
    const entSvRect = await getRect('#nexos-habit-color-popover .nh-cp-sv');
    await mouseDrag(entSvRect.left + entSvRect.width * 0.8, entSvRect.top + entSvRect.height * 0.2, entSvRect.left + entSvRect.width * 0.35, entSvRect.top + entSvRect.height * 0.35, 3);
    const entHueRect = await getRect('#nexos-habit-color-popover .nh-cp-hue');
    await mouseDrag(entHueRect.left + entHueRect.width * 0.15, entHueRect.cy, entHueRect.left + entHueRect.width * 0.55, entHueRect.cy, 3);
    const entAfterPick = await evalJs(`(() => {
      const pop = document.getElementById('nexos-habit-color-popover');
      const open = !!pop && !pop.hidden;
      const pickedHex = document.getElementById('ent-quick-habit-color').value;
      const doneBtn = pop ? pop.querySelector('.nh-cp-done') : null;
      if (doneBtn) doneBtn.click();
      document.getElementById('ent-quick-habit-name').value = 'Drink 2L water';
      addEnterpriseQuickHabit();
      const quickAdded = state.habits.find(h => h.name === 'Drink 2L water');
      return { open, pickedHex, addedColor: quickAdded ? quickAdded.color : '', createdKey: quickAdded ? quickAdded.createdKey : '' };
    })()`);
    assert.strictEqual(entAfterPick.open, true, 'Enterprise custom picker stays open across SV and hue drag');
    assert.strictEqual(entAfterPick.addedColor.toLowerCase(), entAfterPick.pickedHex.toLowerCase(), 'Enterprise inline quick add creates habit with chosen custom color');
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(entAfterPick.createdKey), 'Enterprise inline quick add stamps createdKey');

    // Enterprise Mobile 390px + 320px checks
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await evalJs('switchNexusView("dashboard");');
    const entLive = await evalJs(`(() => {
      const headings = Array.from(document.querySelectorAll('#ent-dashboard-grid .dash-card-title')).map(h => h.textContent.replace(/^[🎯◎◈◧]\\s*/u, '').trim());
      switchNexusView('habits');
      openNewHabitModal();
      const modalSwatches = document.querySelectorAll('#ent-habit-modal-palette-dock .habit-swatch').length;
      const modalCustom = !!document.querySelector('#modal-new-habit input[type="color"]#new-habit-modal-color') && !!document.querySelector('#ent-habit-modal-palette-dock .habit-swatch-custom');
      setEnterpriseHabitModalColor('#F97316');
      document.getElementById('new-habit-modal-name').value = 'Stretch 10m';
      submitNewHabitModal();
      const added = state.habits.find(h => h.name === 'Stretch 10m');
      const detailBtnClosed = document.querySelector('.habit-detail-btn')?.textContent?.trim() || '';
      const hasBoxGlyph = document.body.innerText.includes('▥');
      toggleHabitDetail(added.id);
      const detailBtnOpen = document.querySelector('.habit-detail-btn.active')?.textContent?.trim() || '';
      startEditHabit(added.id);
      const editSwatches = document.querySelectorAll('.habit-edit-bar .habit-swatch').length;
      cancelEditHabit();
      // Mark today checked & verify hex color styling
      const todayKey = localDateKey();
      added.checks = added.checks || {};
      added.checks[todayKey] = true;
      renderHabits();
      const checkedBg = document.querySelector('.habit-day-check-btn.checked')?.style?.background || '';
      const habitsOverflow = document.documentElement.scrollWidth > window.innerWidth;

      switchNexusView('dashboard');
      openEnterpriseEditHomeSheet();
      const bodyChildren = Array.from(document.querySelectorAll('#modal-ent-edit-home .ent-horizon-body > *')).map(el => el.tagName.toLowerCase());
      const presetsFold = document.querySelector('#modal-ent-edit-home .horizon-presets-fold');
      const modalText = document.getElementById('modal-ent-edit-home').textContent || '';
      const tilesBeforeHide = document.querySelectorAll('#ent-horizon-preview-grid .hx-prev-tile').length;
      previewEnterpriseHorizonChange(NexAdaptive.toggleWidgetHidden(getEnterpriseAdaptivePrefs(), 'notes', true));
      const tilesAfterHide = document.querySelectorAll('#ent-horizon-preview-grid .hx-prev-tile').length;
      const showChip = document.querySelector('#ent-horizon-preview-grid [data-horizon-show="notes"]');
      const showChipText = showChip ? showChip.textContent.trim() : '';
      if (showChip) showChip.click();
      const tilesAfterShow = document.querySelectorAll('#ent-horizon-preview-grid .hx-prev-tile').length;
      const editOverflow = document.documentElement.scrollWidth > window.innerWidth;
      closeEnterpriseEditHomeSheet(false);

      return {
        headings, modalSwatches, modalCustom, addedColor: added.color,
        detailBtnClosed, detailBtnOpen, editSwatches, hasBoxGlyph, checkedBg, habitsOverflow,
        bodyChildren, presetsOpen: presetsFold ? presetsFold.open : null,
        hasUndefinedText: modalText.includes('undefined'),
        tilesBeforeHide, tilesAfterHide, showChipText, tilesAfterShow, editOverflow
      };
    })()`);
    assert.deepStrictEqual(entLive.headings, ['Tasks', 'Focus Timer', 'Habits', 'Notes'], 'Enterprise Home displays clear widget titles');
    assert.strictEqual(entLive.modalSwatches, 5, 'Enterprise New Habit modal renders 5 curated swatches');
    assert.strictEqual(entLive.modalCustom, true, 'Enterprise New Habit modal includes custom color picker');
    assert.strictEqual(String(entLive.addedColor || '').toLowerCase(), '#f97316', 'Enterprise habit inherits chosen custom palette color');
    assert.ok(entLive.checkedBg.includes('249, 115, 22') || entLive.checkedBg.toLowerCase().includes('#f97316'), 'Enterprise checked day button renders custom color background');
    assert.ok(entLive.detailBtnClosed === 'Stats' && entLive.detailBtnOpen === 'Hide', 'Enterprise habit detail button toggles Stats / Hide cleanly');
    assert.strictEqual(entLive.editSwatches, 5, 'Enterprise habit edit bar includes 5 swatches');
    assert.strictEqual(entLive.hasBoxGlyph, false, 'Enterprise contains zero ▥ glyphs');
    assert.strictEqual(entLive.habitsOverflow, false, 'Enterprise Habits mobile 390px has zero overflow');
    assert.deepStrictEqual(entLive.bodyChildren, ['div', 'details'], 'Enterprise Edit Home puts Dashboard Widgets first and Presets inside <details>');
    assert.strictEqual(entLive.presetsOpen, false, 'Enterprise Edit Home presets fold starts collapsed');
    assert.strictEqual(entLive.hasUndefinedText, false, 'Enterprise Edit Home has zero "undefined" preset descriptions');
    assert.strictEqual(entLive.tilesBeforeHide, 4);
    assert.strictEqual(entLive.tilesAfterHide, 3);
    assert.strictEqual(entLive.showChipText, '+ Show Notes');
    assert.strictEqual(entLive.tilesAfterShow, 4, 'Clicking + Show chip restores hidden widget in Enterprise');
    assert.strictEqual(entLive.editOverflow, false, 'Enterprise Edit Home mobile 390px has zero overflow');

    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
    await evalJs(`(() => { switchNexusView('habits'); document.querySelector('#ent-quick-habit-palette-dock .habit-swatch-custom').click(); })()`);
    const ent320 = await evalJs(`(() => {
      const pop = document.getElementById('nexos-habit-color-popover');
      const pr = pop.getBoundingClientRect();
      const over = document.documentElement.scrollWidth > window.innerWidth;
      if (typeof NexHabits !== 'undefined') NexHabits.closeColorPicker();
      return { over, popInBounds: pr.left >= 0 && pr.right <= 320 && pr.top >= 0 && pr.bottom <= 700 };
    })()`);
    assert.strictEqual(ent320.over, false, 'Enterprise Habits mobile 320px has zero horizontal overflow');
    assert.strictEqual(ent320.popInBounds, true, 'Enterprise custom color popover fits inside 320px mobile screen without clipping');

    assert.deepStrictEqual(errors, [], 'Zero runtime errors in browser UX improvement checks');
  } finally {
    try { releaseBootstraps(); } catch {}
    try { ws && ws.close(); } catch {}
    try { chrome.kill(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
}

runBrowserChecks().then(() => {
  console.log('NexOS UX improvements, 0ms boot cache, palette & Edit Home tests passed.');
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
