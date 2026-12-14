'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const ROOT = path.resolve(__dirname, '..');
const app = require(path.join(ROOT, 'server.js'));
require(path.join(ROOT, 'lib/frontend/adaptive.js'));
const NexAdaptive = globalThis.NexAdaptive;

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p));
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.errors = [];
    this.badNet = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails;
        this.errors.push(d?.exception?.description || d?.text || 'Uncaught exception');
      } else if (msg.method === 'Network.responseReceived') {
        const r = msg.params?.response;
        if (r && r.url.startsWith('http://127.0.0.1') && r.status >= 400 && !r.url.includes('/api/chats')) {
          this.badNet.push(`${r.status} ${r.url}`);
        }
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }
  async waitFor(predicateJs, timeoutMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await this.eval(`Boolean(${predicateJs})`)) return;
      await new Promise((r) => setTimeout(r, 35));
    }
    throw new Error(`Timed out waiting for: ${predicateJs}`);
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

async function waitForDevTools(port, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new Error('Chrome DevTools failed to start');
}

function testAdaptiveRecentRemovalRules() {
  const dflt = NexAdaptive.buildDefaults('balanced');
  assert.equal('recent' in dflt.navigation, false, 'Default navigation no longer emits sidebar recent array');
  assert.equal('recentUpdatedAt' in dflt.navigation, false, 'Default navigation no longer emits recentUpdatedAt');
  assert.equal(NexAdaptive.recordVisit, undefined, 'Obsolete recordVisit helper removed cleanly');
  assert.equal(NexAdaptive.getVisibleRecent, undefined, 'Obsolete getVisibleRecent helper removed cleanly');

  const migrated = NexAdaptive.sanitizePrefs({
    profileId: 'study',
    updatedAt: 5000,
    navigation: {
      pinned: ['focus', 'notes'],
      order: ['dashboard', 'study', 'focus'],
      recent: ['invalid_view', 'calendar', 'habits'],
      recentUpdatedAt: 99999,
    },
  });
  assert.equal(migrated.profileId, 'study', 'Legacy recent migration preserves profile preset');
  assert.deepEqual(migrated.navigation.pinned, ['focus', 'notes'], 'Legacy recent migration preserves pinned destinations');
  assert.equal(migrated.navigation.order[1], 'study', 'Legacy recent migration preserves nav order');
  assert.equal('recent' in migrated.navigation, false, 'sanitizePrefs drops stale legacy recent list safely');

  assert.equal(NexAdaptive.resolveValidViewId('bogus-view'), '', 'Unknown view ID rejected cleanly');
  assert.equal(NexAdaptive.resolveValidViewId('pomodoro'), 'focus', 'Classic pomodoro maps cleanly to focus');

  const restored = NexAdaptive.restoreDefaults(migrated);
  assert.equal(restored.appearance.accentPreset, 'theme', 'restoreDefaults restores default theme accent');
  console.log('NexOS 5.1.0 adaptive migration & sidebar simplification unit checks passed.');
}

async function main() {
  testAdaptiveRecentRemovalRules();

  const browserPath = findBrowser();
  if (!browserPath) {
    console.log('SKIP: Chrome/Edge binary not found for 4.9.3 CDP checks.');
    return;
  }

  process.env.JWT_SECRET = 'nexos-493-test-secret';
  const User = mongoose.models.User;
  const UserState = mongoose.models.UserState;
  const Chat = mongoose.models.Chat;
  const PushPreference = mongoose.models.PushPreference;
  const StudyDocument = mongoose.models.StudyDocument;

  const origReady = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  const origUserFind = User.findById;
  const origStateFindOne = UserState.findOne;
  const origStateCreate = UserState.create;
  const origStateUpdate = UserState.findOneAndUpdate;
  const origChatFind = Chat.find;
  const origPushFind = PushPreference.findOne;
  const origStudyFind = StudyDocument && StudyDocument.find;

  const uid = '507f1f77bcf86cd799439610';
  const userDocs = new Map([[uid, {
    _id: 'st-493', userId: uid, rev: 1, updatedAt: new Date(),
    data: {
      tasks: [
        { id: 't1', title: 'Sprint task one', col: 'todo', priority: 'high', due: '2026-12-01', created: Date.now() },
        { id: 't2', title: 'Sprint task two', col: 'inprogress', priority: 'medium', due: '2026-12-02', created: Date.now() },
      ],
      habits: [
        { id: 'h1', name: 'Deep Reading', color: '#3b82f6', checks: {}, streak: 3, goal: 5, remindAt: '08:30' },
      ],
      notes: [
        { id: 'n1', title: 'Design Spec', content: 'Initial draft note.', tags: ['spec'], pinned: true, created: Date.now() },
        { id: 'n2', title: 'Meeting Log', content: 'Weekly sync points.', tags: [], pinned: false, created: Date.now() - 1000 },
      ],
      pomodoroLog: [],
      seeded: true,
      profile: { goal: 'projects', at: Date.now() - 86400000 },
    },
  }]]);

  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
  User.findById = () => ({ select() { return this; }, async lean() { return { _id: uid, name: 'Polish QA', email: 'qa493@nexos.test', picture: '' }; } });
  UserState.findOne = () => ({ select() { return this; }, async lean() { return userDocs.get(uid) || null; } });
  UserState.create = async (p) => { const d = { _id: 'st-' + uid, userId: uid, rev: 1, updatedAt: new Date(), data: p.data }; userDocs.set(uid, d); return d; };
  UserState.findOneAndUpdate = (f, u) => ({ select() { return this; }, async lean() { const prev = userDocs.get(uid) || { rev: 0 }; const next = { ...prev, rev: prev.rev + 1, updatedAt: new Date(), data: u.$set.data }; userDocs.set(uid, next); return next; } });
  Chat.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, async lean() { return []; } });
  PushPreference.findOne = () => ({ select() { return this; }, async lean() { return { enabled: true, reminderTime: '09:00' }; } });
  if (StudyDocument) StudyDocument.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, async lean() { return []; } });

  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexos-493-'));
  const dbgPort = 19830 + Math.floor(Math.random() * 400);
  const chrome = spawn(browserPath, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${tmpDir}`, 'about:blank',
  ], { stdio: 'ignore' });
  const cdp = new CDPClient(await waitForDevTools(dbgPort));

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    const token = jwt.sign({ id: uid }, process.env.JWT_SECRET, { expiresIn: '2h' });
    await cdp.send('Network.setCookie', { name: 'token', value: token, url: base, httpOnly: true });

    // 1. ENTERPRISE RECENT REMOVAL + SETTINGS AUDIT
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `${base}/enterprise` });
    await cdp.waitFor('document.readyState === "complete" && typeof enterpriseSession !== "undefined" && enterpriseSession.ready === true');

    const recentRemovalCheck = await cdp.eval(`(() => {
      switchNexusView('focus');
      switchNexusView('habits');
      switchNexusView('dashboard');
      return {
        entRecentEl: document.getElementById('ent-nav-recent'),
        hasPinnedHost: Boolean(document.getElementById('ent-nav-pinned')),
        navKeysOk: 'recent' in (state.adaptivePrefs?.navigation || {}) === false,
      };
    })()`);
    assert.equal(recentRemovalCheck.entRecentEl, null, 'Enterprise sidebar Recent container removed intentionally');
    assert.equal(recentRemovalCheck.hasPinnedHost, false, 'Enterprise sidebar Pinned section is removed');
    assert.equal(recentRemovalCheck.navKeysOk, true, 'No stale Recent navigation array in Enterprise prefs');

    // Enterprise Settings 9-viewport audit @ 120% textScale + compact density + Daylight contrast check
    await cdp.eval(`updateEnterpriseAppearancePref('textScale', 120); updateEnterpriseAppearancePref('interfaceDensity', 'compact'); openEnterpriseSettingsModal('all');`);
    await new Promise((r) => setTimeout(r, 60));
    const viewports = [
      [1920, 1080], [1440, 900], [1366, 768], [1024, 768],
      [768, 1024], [430, 932], [390, 844], [360, 740], [320, 700],
    ];
    for (const [w, h] of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 768 });
      const m = await cdp.eval(`(() => {
        const dlg = document.querySelector('#modal-enterprise-settings .ent-settings-dialog');
        const main = document.getElementById('ent-settings-main');
        const hdr = document.getElementById('ent-settings-pane-header');
        const savePill = document.getElementById('ent-settings-save-status');
        return {
          docOv: document.documentElement.scrollWidth - window.innerWidth,
          mainOv: main.scrollWidth - main.clientWidth,
          dlgOv: dlg.scrollWidth - dlg.clientWidth,
          hdrOverlap: hdr.getBoundingClientRect().bottom > main.getBoundingClientRect().top + 1,
          dlgBottom: dlg.getBoundingClientRect().bottom,
          savePillVisible: Boolean(savePill && getComputedStyle(savePill).display !== 'none'),
        };
      })()`);
      assert.ok(m.docOv <= 0, `Enterprise ${w}x${h} has no doc overflow (got ${m.docOv})`);
      assert.ok(m.mainOv <= 0, `Enterprise Settings ${w}x${h} has no main horizontal overflow (got ${m.mainOv})`);
      assert.ok(m.dlgOv <= 0, `Enterprise Settings ${w}x${h} has no dialog horizontal overflow`);
      assert.equal(m.hdrOverlap, false, `Enterprise Settings ${w}x${h} sticky header does not cover main`);
      assert.ok(m.dlgBottom <= h + 1, `Enterprise Settings ${w}x${h} dialog height fits viewport`);
      assert.equal(m.savePillVisible, true, `Enterprise save badge remains visible at ${w}x${h}`);
    }

    // Enterprise Daylight light-theme accent contrast check & habit delete trash check
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const entModuleChecks = await cdp.eval(`(() => {
      closeModal('modal-enterprise-settings');
      applyNexusTheme('apple-light');
      updateEnterpriseAppearancePref('accentPreset', 'amber');
      const lightAmberPrimary = getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim();
      document.documentElement.setAttribute('data-reduced-motion', '1');
      let confettiCreated = false;
      window.confetti = () => { confettiCreated = true; };
      playCompletionConfetti();
      window.confirm = () => true;
      deleteHabit('h1');
      const trashed = (enterpriseSession.pendingTrash || []).find(e => e.item && e.item.id === 'h1');
      return { lightAmberPrimary, confettiCreated, goalPreserved: trashed?.item?.goal, remindPreserved: trashed?.item?.remindAt };
    })()`);
    assert.equal(entModuleChecks.lightAmberPrimary, '#9A4800', 'Daylight Amber accent uses accessible dark-amber token');
    assert.equal(entModuleChecks.confettiCreated, false, 'Reduced motion suppresses confetti burst');
    assert.equal(entModuleChecks.goalPreserved, 5, 'Enterprise deleteHabit preserves weekly goal in Trash');
    assert.equal(entModuleChecks.remindPreserved, '08:30', 'Enterprise deleteHabit preserves remindAt in Trash');

    // Reset Enterprise prefs & restore reduced motion before switching to Classic
    await cdp.eval(`updateEnterpriseAppearancePref('accentPreset', 'theme'); updateEnterpriseAppearancePref('reducedMotion', false);`);

    // 2. CLASSIC RECENT REMOVAL -> ACCENT EMPHASIS + CLASSIC SETTINGS + MODULE BUG FIXES
    await cdp.send('Page.navigate', { url: `${base}/classic` });
    await cdp.waitFor('document.readyState === "complete" && typeof currentUser !== "undefined" && Boolean(currentUser)');

    const classicRecentEl = await cdp.eval(`document.getElementById('classic-nav-recent')`);
    assert.equal(classicRecentEl, null, 'Classic sidebar Recent container removed intentionally');

    // Classic Accent Emphasis across all 4 design+theme combinations & all 5 options
    const classicAccentCheck = await cdp.eval(`(() => {
      const parseRgb = (s) => {
        const raw = String(s || '');
        const i = raw.indexOf('('), j = raw.indexOf(')');
        if (i < 0 || j < 0) return null;
        const nums = raw.slice(i + 1, j).split(',').map(Number);
        return nums.length >= 3 ? nums.slice(0, 3) : null;
      };
      const lum = ([r, g, b]) => [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
      const cr = (a, b) => {
        const c1 = parseRgb(a), c2 = parseRgb(b);
        if (!c1 || !c2) return 0;
        const l1 = lum(c1), l2 = lum(c2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const out = [];
      for (const [design, theme] of [['google', 'light'], ['google', 'dark'], ['apple', 'light'], ['apple', 'dark']]) {
        NexUI.setDesign(design); NexUI.setTheme(theme);
        for (const acc of ['cobalt', 'emerald', 'violet', 'amber']) {
          updateClassicAppearancePref('accentPreset', acc);
          const csBody = getComputedStyle(document.body);
          const btnCs = getComputedStyle(document.querySelector('.btn-primary'));
          out.push({
            key: design + '-' + theme + '-' + acc,
            accent: csBody.getPropertyValue('--accent').trim(),
            btnBg: btnCs.backgroundColor,
            contrast: Math.round(cr(btnCs.color, btnCs.backgroundColor) * 100) / 100,
            ringStop: document.querySelector('#ringGrad stop:first-child')?.getAttribute('stop-color') || ''
          });
        }
      }
      return out;
    })()`);
    for (const row of classicAccentCheck) {
      assert.ok(row.contrast >= 4.5, `${row.key} .btn-primary contrast >= 4.5:1 (got ${row.contrast})`);
      assert.equal(row.ringStop.toLowerCase(), row.accent.toLowerCase(), `${row.key} SVG ring stop matches accent token`);
    }
    const distinctLightAccents = new Set(classicAccentCheck.filter((r) => r.key.startsWith('google-light-')).map((r) => r.accent));
    assert.equal(distinctLightAccents.size, 4, 'All 4 accent presets apply distinct tokens in Classic Soft Light');

    // Classic Accent survives reload, and resets to default when theme/design changes
    await cdp.eval(`NexUI.setDesign('google'); NexUI.setTheme('light'); updateClassicAppearancePref('accentPreset', 'violet');`);
    await cdp.send('Page.reload', { ignoreCache: true });
    await cdp.waitFor('document.readyState === "complete" && typeof currentUser !== "undefined" && Boolean(currentUser)');
    assert.equal(await cdp.eval(`document.documentElement.dataset.accent`), 'violet', 'Classic Accent persists across reload');
    await cdp.eval(`NexUI.setDesign('apple'); NexUI.setTheme('dark');`);
    assert.equal(await cdp.eval(`document.documentElement.dataset.accent`), 'theme', 'Classic Accent resets to theme default on theme/design change');
    await cdp.eval(`window.confirm = () => true; resetAllClassicPreferences();`);
    assert.equal(await cdp.eval(`getClassicAdaptivePrefs().appearance.accentPreset`), 'theme', 'Classic reset preferences restores default accent');

    // Classic Settings padding, Apple preview visible in Soft design & 9 viewports @ 120% scale
    await cdp.eval(`NexUI.setDesign('google'); NexUI.setTheme('light'); updateClassicAppearancePref('textScale', 120); openProfile('appearance');`);
    const clsStyleCheck = await cdp.eval(`(() => {
      const card = document.querySelector('#profile-appearance');
      const cs = getComputedStyle(card);
      const applePrev = getComputedStyle(document.querySelector('.dp-apple')).backgroundImage;
      return { padLeft: parseFloat(cs.paddingLeft), padRight: parseFloat(cs.paddingRight), applePrev };
    })()`);
    assert.ok(clsStyleCheck.padLeft >= 14 && clsStyleCheck.padRight >= 14, 'Classic settings card has proper horizontal padding');
    assert.ok(clsStyleCheck.applePrev.includes('gradient'), 'Glass preview swatch renders gradient even while Soft design is active');

    for (const [w, h] of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 768 });
      const m = await cdp.eval(`(() => {
        const mod = document.querySelector('#profile-modal .modal');
        return { docOv: document.documentElement.scrollWidth - window.innerWidth, modOv: mod.scrollWidth - mod.clientWidth, h: mod.getBoundingClientRect().height };
      })()`);
      assert.ok(m.docOv <= 0, `Classic ${w}x${h} has no doc overflow`);
      assert.ok(m.modOv <= 0, `Classic Settings ${w}x${h} has no modal overflow at 120% scale`);
      assert.ok(m.h <= h + 1, `Classic Settings ${w}x${h} height fits viewport`);
    }

    // Classic Cycle 3 Module Bug Fixes: filterNotes isolation, saveTaskModal/dragEnd cleanup, Undo double-click guard, incomplete Continue bar
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.eval(`closeProfile();`);
    const moduleRes = await cdp.eval(`(async () => {
      // 1. Smart Notes filterNotes does not wipe Kanban active pill
      setClassicKanbanFilter('high', document.querySelector('#classic-kanban-filter-bar [data-kf="high"]'));
      filterNotes('pinned', document.querySelectorAll('#view-notes .notes-filter .filter-btn')[1]);
      const kanbanHighStillActive = document.querySelector('#classic-kanban-filter-bar [data-kf="high"]').classList.contains('active');
      const notesPinnedActive = document.querySelectorAll('#view-notes .notes-filter .filter-btn')[1].classList.contains('active');

      // 2. saveTaskModal clears editingTaskId & dragEnd clears dragId
      openTaskModal('t1');
      document.getElementById('modal-title-input').value = 'Sprint task one edited';
      saveTaskModal();
      const postSaveEditId = editingTaskId;
      dragStart('t1'); dragEnd();
      const postDragEndId = dragId;

      // 3. Double-clicking toast Undo button only restores once
      const preLen = state.tasks.length;
      deleteTask('t1');
      const undoBtn = document.querySelector('#toasts .toast-action');
      undoBtn.click();
      undoBtn.click();
      const postLen = state.tasks.length;

      // 4. Classic live sendMessage incomplete response renders Continue bar immediately
      const origCallAI = callAIChat;
      callAIChat = async () => ({ text: 'Partial answer...', incomplete: true, incompleteReason: 'MAX_TOKENS', chatId: 'c1', updatedAt: Date.now() });
      switchView('ai');
      document.getElementById('chat-input').value = 'Draft sprint plan';
      await sendMessage();
      callAIChat = origCallAI;
      const hasContinueBar = Boolean(document.querySelector('#chat-messages .nx-incomplete-bar button'));

      return { kanbanHighStillActive, notesPinnedActive, postSaveEditId, postDragEndId, preLen, postLen, hasContinueBar };
    })()`);
    assert.equal(moduleRes.kanbanHighStillActive, true, 'Smart Notes filter never clears Kanban active filter button');
    assert.equal(moduleRes.notesPinnedActive, true);
    assert.equal(moduleRes.postSaveEditId, null, 'saveTaskModal clears editingTaskId');
    assert.equal(moduleRes.postDragEndId, null, 'dragEnd clears dragId');
    assert.equal(moduleRes.postLen, moduleRes.preLen, 'Double-clicking Undo toast button never duplicates deleted task');
    assert.equal(moduleRes.hasContinueBar, true, 'Live incomplete SSE/AI reply immediately displays Continue bar in Classic');

    // 3. RECOVERY MERGE ADAPTIVE + STATS CHECK
    await cdp.send('Page.navigate', { url: `${base}/recover.html` });
    await cdp.waitFor('document.readyState === "complete" && typeof window.NexRecover === "object"');
    const recMerge = await cdp.eval(`(() => {
      const todayKey = new Date().toISOString().slice(0, 10);
      const localNow = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
      const cur = { tasks: [], habits: [], notes: [], pomodoroLog: [], adaptivePrefs: null };
      const inc = {
        tasks: [], habits: [], notes: [],
        pomodoroLog: [{ date: localNow, minutes: 25 }],
        adaptivePrefs: { v: 1, profileId: 'study', updatedAt: 99999, navigation: { recent: ['focus'], recentUpdatedAt: 99999 } }
      };
      return window.NexRecover.mergeWorkspaceBackups(cur, inc);
    })()`);
    assert.equal(recMerge.adaptivePrefs.profileId, 'study', 'mergeWorkspaceBackups preserves restored adaptivePrefs when current adaptivePrefs is null');
    assert.equal(recMerge.pomodoroStats.totalToday, 25, 'mergeWorkspaceBackups recalculates today focus minutes');
    assert.equal(recMerge.pomodoroStats.sessionsToday, 1);

    assert.deepEqual(cdp.errors, [], 'Zero uncaught runtime errors during 4.9.3 CDP suite');
    assert.deepEqual(cdp.badNet, [], 'Zero unexpected HTTP >=400 errors during 4.9.3 CDP suite');
    console.log('NexOS 4.9.3 Project Polish complete browser verification passed.');
  } finally {
    cdp.close();
    try { chrome.kill(); } catch (_) {}
    srv.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
    if (origReady) Object.defineProperty(mongoose.connection, 'readyState', origReady);
    User.findById = origUserFind;
    UserState.findOne = origStateFindOne;
    UserState.create = origStateCreate;
    UserState.findOneAndUpdate = origStateUpdate;
    Chat.find = origChatFind;
    PushPreference.findOne = origPushFind;
    if (StudyDocument && origStudyFind) StudyDocument.find = origStudyFind;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
