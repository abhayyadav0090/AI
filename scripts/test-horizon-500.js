'use strict';

/**
 * NexOS 5.0.0 (Project Horizon) comprehensive release, unit, schema,
 * and cross-viewport CDP browser verification suite.
 */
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
require(path.join(ROOT, 'lib', 'frontend', 'adaptive.js'));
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

function runReleaseAndUnitChecks() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  const classicHtml = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const entHtml = fs.readFileSync(path.join(ROOT, 'public', 'enterprise.html'), 'utf8');
  const contactHtml = fs.readFileSync(path.join(ROOT, 'public', 'contact.html'), 'utf8');
  const privacyHtml = fs.readFileSync(path.join(ROOT, 'public', 'privacy.html'), 'utf8');
  const studyJs = fs.readFileSync(path.join(ROOT, 'lib', 'frontend', 'study.js'), 'utf8');
  const releaseNotes510Path = path.join(ROOT, 'RELEASE-NOTES', 'RELEASE-NOTES NexOS 5.0', 'RELEASE-NOTES-5.1.0.md');
  const releaseNotes511Path = path.join(ROOT, 'RELEASE-NOTES', 'RELEASE-NOTES NexOS 5.0', 'RELEASE-NOTES-5.1.1.md');
  const releaseNotes512Path = path.join(ROOT, 'RELEASE-NOTES', 'RELEASE-NOTES NexOS 5.0', 'RELEASE-NOTES-5.1.2.md');
  const releaseNotes513Path = path.join(ROOT, 'RELEASE-NOTES', 'RELEASE-NOTES NexOS 5.0', 'RELEASE-NOTES-5.1.3.md');
  const releaseNotes520Path = path.join(ROOT, 'RELEASE-NOTES', 'RELEASE-NOTES NexOS 5.0', 'RELEASE-NOTES-5.2.0.md');
  const releaseNotes521Path = path.join(ROOT, 'RELEASE-NOTES', 'RELEASE-NOTES NexOS 5.0', 'RELEASE-NOTES-5.2.1.md');
  const releaseNotes530Path = path.join(ROOT, 'RELEASE-NOTES', 'RELEASE-NOTES NexOS 5.0', 'RELEASE-NOTES-5.3.0.md');

  assert.equal(pkg.version, '5.4.1', 'package.json must declare version 5.4.1');
  assert.equal(lock.version, '5.4.1', 'package-lock.json must declare version 5.4.1');
  assert.equal(lock.packages[''].version, '5.4.1', 'package-lock root package must declare 5.4.1');
  assert.ok(pkg.scripts.test.includes('node scripts/test-horizon-500.js'), 'npm test script runs test-horizon-500.js');
  assert.ok(pkg.scripts.test.includes('node scripts/test-focus-session-510.js'), 'npm test script runs Focus session regression tests');
  assert.ok(compose.includes('com.nexos.version=5.4.1'), 'docker-compose label aligned to 5.4.1');
  assert.ok(readme.includes('Current source release: 5.4.1.'), 'README identifies 5.4.1 as current release');
  assert.ok(readme.includes('[Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.1.0.md)'), 'README links 5.1.0 release notes');
  assert.ok(readme.includes('[Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.1.1.md)'), 'README links 5.1.1 release notes');
  assert.ok(readme.includes('[Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.1.2.md)'), 'README links 5.1.2 release notes');
  assert.ok(readme.includes('[Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.1.3.md)'), 'README links 5.1.3 release notes');
  assert.ok(readme.includes('[Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.2.0.md)'), 'README links 5.2.0 release notes');
  assert.ok(readme.includes('[Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.2.1.md)'), 'README links 5.2.1 release notes');
  assert.ok(readme.includes('[Notes](RELEASE-NOTES/RELEASE-NOTES%20NexOS%205.0/RELEASE-NOTES-5.3.0.md)'), 'README links 5.3.0 release notes');
  assert.ok(fs.existsSync(releaseNotes510Path) && fs.existsSync(releaseNotes511Path) && fs.existsSync(releaseNotes512Path) && fs.existsSync(releaseNotes513Path) && fs.existsSync(releaseNotes520Path) && fs.existsSync(releaseNotes521Path) && fs.existsSync(releaseNotes530Path), 'RELEASE-NOTES-5.1.0.md through 5.3.0.md exist in RELEASE-NOTES NexOS 5.0');
  assert.ok(fs.readFileSync(releaseNotes510Path, 'utf8').startsWith('# NexOS 5.1.0'), 'RELEASE-NOTES-5.1.0.md header present');
  assert.ok(fs.readFileSync(releaseNotes511Path, 'utf8').startsWith('# NexOS 5.1.1'), 'RELEASE-NOTES-5.1.1.md header present');
  assert.ok(fs.readFileSync(releaseNotes512Path, 'utf8').startsWith('# NexOS 5.1.2'), 'RELEASE-NOTES-5.1.2.md header present');
  assert.ok(fs.readFileSync(releaseNotes513Path, 'utf8').startsWith('# NexOS 5.1.3'), 'RELEASE-NOTES-5.1.3.md header present');
  assert.ok(fs.readFileSync(releaseNotes520Path, 'utf8').startsWith('# NexOS 5.2.0'), 'RELEASE-NOTES-5.2.0.md header present');
  assert.ok(fs.readFileSync(releaseNotes521Path, 'utf8').startsWith('# NexOS 5.2.1'), 'RELEASE-NOTES-5.2.1.md header present');
  assert.ok(fs.readFileSync(releaseNotes530Path, 'utf8').startsWith('# NexOS 5.3.0'), 'RELEASE-NOTES-5.3.0.md header present');
  assert.ok(sw.includes("const CACHE = 'nexos-shell-v541';"), 'SW cache bumped to nexos-shell-v541');
  assert.ok(sw.includes("'/app.js?v=5.4.1'") && sw.includes("'/enterprise.css?v=5.4.1'") && sw.includes("'/enterprise.js?v=5.4.1'") && sw.includes("'/lib/frontend/adaptive.js?v=5.4.1'") && sw.includes("'/lib/frontend/study.js?v=5.4.1'") && sw.includes("'/lib/frontend/focus-session.js?v=5.4.1'") && sw.includes("'/lib/frontend/workspace-context.js?v=5.4.1'"), 'SW precaches 5.4.1 assets');
  assert.ok(classicHtml.includes('style.css?v=5.4.1') && classicHtml.includes('app.js?v=5.4.1') && classicHtml.includes('workspace-context.js?v=5.4.1'), 'Classic HTML uses 5.4.1 assets');
  assert.ok(entHtml.includes('enterprise.css?v=5.4.1') && entHtml.includes('enterprise.js?v=5.4.1') && entHtml.includes('adaptive.js?v=5.4.1') && entHtml.includes('focus-session.js?v=5.4.1') && entHtml.includes('study.js?v=5.4.1') && entHtml.includes('workspace-context.js?v=5.4.1'), 'Enterprise HTML uses 5.4.1 assets');
  assert.ok(contactHtml.includes('/style.css?v=5.4.1') && privacyHtml.includes('/style.css?v=5.4.1'), 'Contact & Privacy pages reference 5.4.1 CSS');
  assert.ok(!/v=5\.2\.[01]\b/.test(sw) && !/v=5\.2\.[01]\b/.test(classicHtml) && !/v=5\.2\.[01]\b/.test(entHtml), 'No leftover 5.2.0 or 5.2.1 asset queries');
  assert.ok(studyJs.includes('padding-bottom:max(76px'), 'Study Studio embedded mobile safe-area padding present');

  // Verify sidebar Recent removal in DOM and NexAdaptive module + safe legacy migration
  assert.equal(classicHtml.includes('id="classic-nav-recent"'), false, 'Classic sidebar Recent DOM removed');
  assert.equal(entHtml.includes('id="ent-nav-recent"'), false, 'Enterprise sidebar Recent DOM removed');
  assert.equal(NexAdaptive.recordVisit, undefined, 'NexAdaptive.recordVisit removed');
  assert.equal(NexAdaptive.getVisibleRecent, undefined, 'NexAdaptive.getVisibleRecent removed');
  assert.equal(NexAdaptive.RECENT_VISIBLE_LIMIT, undefined, 'RECENT_VISIBLE_LIMIT removed');
  assert.equal(NexAdaptive.RECENT_HISTORY_LIMIT, undefined, 'RECENT_HISTORY_LIMIT removed');

  const migrated = NexAdaptive.sanitizePrefs({
    profileId: 'deep',
    general: { landingView: 'kanban', startupBehavior: 'last' },
    navigation: {
      pinned: ['kanban', 'notes'],
      order: ['dashboard', 'kanban', 'notes', 'focus'],
      hidden: ['ai'],
      collapsedGroups: ['productivity'],
      recent: [{ view: 'focus', ts: 1700000000000 }, { view: 'habits', ts: 1700000100000 }],
      recentUpdatedAt: 1700000200000,
      mobilePrimary: ['dashboard', 'kanban', 'focus', 'notes'],
    },
  });
  assert.equal('recent' in migrated.navigation, false, 'Legacy recent array dropped during migration');
  assert.equal('recentUpdatedAt' in migrated.navigation, false, 'Legacy recentUpdatedAt dropped during migration');
  assert.deepEqual(migrated.navigation.pinned, ['kanban', 'notes'], 'Pinned views preserved on migration');
  assert.deepEqual(migrated.navigation.collapsedGroups, ['productivity'], 'Collapsed groups preserved on migration');
  assert.equal(migrated.general.startupBehavior, 'last', 'startupBehavior=last preserved on migration');
  assert.deepEqual(migrated.navigation.mobilePrimary, ['dashboard', 'kanban', 'focus', 'notes'], 'mobilePrimary preserved');

  console.log('Release alignment & NexAdaptive legacy migration unit checks passed.');
}

async function runBrowserAndServerSuite() {
  const browserPath = findBrowser();
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'nexos-horizon-500-secret';

  const User = mongoose.models.User;
  const UserState = mongoose.models.UserState;
  const Chat = mongoose.models.Chat;
  const PushPreference = mongoose.models.PushPreference;
  const StudyDocument = mongoose.models.StudyDocument;

  const origUserFindById = User.findById;
  const origStateFindOne = UserState.findOne;
  const origStateCreate = UserState.create;
  const origStateFindOneAndUpdate = UserState.findOneAndUpdate;
  const origChatFind = Chat.find;
  const origPushFindOne = PushPreference.findOne;
  const origStudyFind = StudyDocument && StudyDocument.find;

  const uid = '507f1f77bcf86cd799439500';
  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const userDocs = new Map([[uid, {
    _id: 'st-500',
    userId: uid,
    rev: 1,
    updatedAt: new Date(),
    data: {
      tasks: [
        { id: 't1', title: 'Ship Project Horizon mobile layout', col: 'inprogress', priority: 'high', due: todayStr, scheduledHour: 10, created: Date.now() - 8000 },
        { id: 't2', title: 'Audit Kanban mobile stage tabs', col: 'todo', priority: 'high', due: todayStr, scheduledHour: 14, created: Date.now() - 6000 },
        { id: 't3', title: 'Verify keyboard composer safe area', col: 'todo', priority: 'medium', due: '', created: Date.now() - 4000 },
        { id: 't4', title: 'Finalize NexOS 5.0.0 release notes', col: 'review', priority: 'low', due: todayStr, created: Date.now() - 2000 },
      ],
      habits: [
        { id: 'h1', name: 'Deep Work Sprint', color: '#4285F4', checks: { [todayStr]: true }, streak: 6, goal: 7 },
        { id: 'h2', name: 'Evening Shutdown', color: '#34A853', checks: {}, streak: 3, goal: 5 },
      ],
      notes: [
        { id: 'n1', title: 'Horizon Spec', content: 'Mobile-first hierarchy above the fold.', tags: ['horizon'], pinned: true, created: Date.now() - 5000 },
        { id: 'n2', title: 'Release Checklist', content: 'Run full test suite before tagging 5.0.0.', tags: [], pinned: false, created: Date.now() - 2000 },
      ],
      pomodoroLog: [{ date: todayStr, minutes: 25 }],
      seeded: true,
      profile: { goal: 'projects', at: Date.now() - 86400000 },
    },
  }]]);

  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
  User.findById = () => ({ select() { return this; }, async lean() { return { _id: uid, name: 'Horizon Tester', email: 'horizon@nexos.test', picture: '' }; } });
  UserState.findOne = () => ({ select() { return this; }, async lean() { return userDocs.get(uid) || null; } });
  UserState.create = async (p) => { const d = { _id: 'st-' + uid, userId: uid, rev: 1, updatedAt: new Date(), data: p.data }; userDocs.set(uid, d); return d; };
  UserState.findOneAndUpdate = (f, u) => ({
    select() { return this; },
    async lean() {
      const prev = userDocs.get(uid) || { rev: 0 };
      const next = { ...prev, rev: prev.rev + 1, updatedAt: new Date(), data: u.$set.data };
      userDocs.set(uid, next);
      return next;
    },
  });
  Chat.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, async lean() { return []; } });
  PushPreference.findOne = () => ({ select() { return this; }, async lean() { return { enabled: true, reminderTime: '09:00' }; } });
  if (StudyDocument) StudyDocument.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, async lean() { return []; } });

  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const token = jwt.sign({ id: uid }, process.env.JWT_SECRET, { expiresIn: '2h' });
  let serverCleaned = false;
  const cleanupServer = async () => {
    if (serverCleaned) return;
    serverCleaned = true;
    User.findById = origUserFindById;
    UserState.findOne = origStateFindOne;
    UserState.create = origStateCreate;
    UserState.findOneAndUpdate = origStateFindOneAndUpdate;
    Chat.find = origChatFind;
    PushPreference.findOne = origPushFindOne;
    if (StudyDocument && origStudyFind) StudyDocument.find = origStudyFind;
    if (srv.listening) await new Promise(resolve => srv.close(resolve));
  };

  try {
    // Server health + PUT /api/state legacy migration verification
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200, 'GET /api/health responds 200');
    const healthJson = await healthRes.json();
    assert.equal(healthJson.version, require(path.join(ROOT, 'package.json')).version, 'Health endpoint reports package version');

    const curData = userDocs.get(uid).data;
    const putRes = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
      body: JSON.stringify({
        expectedRev: userDocs.get(uid).rev,
        state: {
          ...curData,
          adaptivePrefs: {
            profileId: 'balanced',
            general: { landingView: 'dashboard', startupBehavior: 'last' },
            navigation: {
              pinned: ['kanban', 'notes'],
              order: ['dashboard', 'kanban', 'notes', 'focus'],
              hidden: ['calendar'],
              collapsedGroups: ['productivity'],
              recent: [{ view: 'focus', ts: 1700000000000 }],
              recentUpdatedAt: 1700000100000,
              mobilePrimary: ['dashboard', 'kanban', 'focus', 'notes'],
            },
          },
        },
      }),
    });
    assert.equal(putRes.status, 200, 'PUT /api/state accepts legacy recent payload without validation error');
    const storedAdaptive = userDocs.get(uid).data.adaptivePrefs;
    const storedNav = storedAdaptive.navigation;
    assert.equal('recent' in storedNav, false, 'Server drops recent during state persistence');
    assert.equal('recentUpdatedAt' in storedNav, false, 'Server drops recentUpdatedAt during state persistence');
    assert.deepEqual(storedNav.pinned, ['kanban', 'notes'], 'Server preserves pinned views');
    assert.equal(storedAdaptive.general.startupBehavior, 'last', 'Server preserves startupBehavior=last');
  } catch (err) {
    await cleanupServer();
    throw err;
  }

  // Node/server checks above always run. Only the browser-dependent CDP part is optional.
  if (!browserPath || process.env.NEXOS_SKIP_BROWSER === '1') {
    if (process.env.NEXOS_REQUIRE_BROWSER === '1') {
      await cleanupServer();
      throw new Error('NEXOS_REQUIRE_BROWSER=1 but Chrome/Edge browser checks cannot run.');
    }
    await cleanupServer();
    console.log(`SKIP: Horizon CDP browser checks (${!browserPath ? 'Chrome/Edge not installed' : 'NEXOS_SKIP_BROWSER=1'}); Node health and PUT /api/state checks passed.`);
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexos-500-'));
  const dbgPort = 19910 + Math.floor(Math.random() * 400);
  const chrome = spawn(browserPath, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${tmpDir}`, 'about:blank',
  ], { stdio: 'ignore' });
  let cdp = null;

  try {
    cdp = new CDPClient(await waitForDevTools(dbgPort));
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await cdp.send('Network.setCookie', { name: 'token', value: token, url: base, httpOnly: true });

    // =========================================================================
    // 1. CLASSIC MOBILE + DESKTOP HORIZON VERIFICATION
    // =========================================================================
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: `${base}/classic` });
    await cdp.waitFor('document.readyState === "complete" && typeof currentUser !== "undefined" && Boolean(currentUser) && document.getElementById("dash-tasks-list")?.children?.length > 0');
    await new Promise((r) => setTimeout(r, 150));

    const clHome = await cdp.eval(`(() => {
      const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
      const topbar = box('.topbar');
      const priorities = box('#classic-dashboard-widgets .widget[data-widget="tasks"]');
      const guide = document.getElementById('guide-card');
      const kpiStyle = getComputedStyle(document.querySelector('#view-dashboard .stats-grid'));
      const nav = document.getElementById('bottom-nav');
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        recentEl: document.getElementById('classic-nav-recent'),
        prioritiesBelowTopbar: priorities && topbar ? Math.round(priorities.top - topbar.bottom) : 9999,
        kpiCount: document.querySelectorAll('#view-dashboard .stats-grid .stat-card').length,
        kpiCols: kpiStyle.gridTemplateColumns.split(' ').filter(Boolean).length,
        guideCollapsed: Boolean(guide && guide.classList.contains('is-collapsed')),
        navBtns: nav ? nav.querySelectorAll('button').length : 0,
      };
    })()`);
    assert.ok(clHome.overflow <= 0, `Classic 390x844 zero horizontal overflow (got ${clHome.overflow})`);
    assert.equal(clHome.recentEl, null, 'Classic sidebar Recent section is absent');
    assert.ok(clHome.prioritiesBelowTopbar <= 330, `Classic mobile priorities visible early (${clHome.prioritiesBelowTopbar}px below topbar)`);
    assert.equal(clHome.kpiCount, 4, 'Classic KPI grid has 4 cards');
    assert.equal(clHome.kpiCols, 2, 'Classic mobile KPI grid uses 2 columns');
    assert.equal(clHome.guideCollapsed, true, 'Classic mobile onboarding guide starts collapsed');
    assert.equal(clHome.navBtns, 5, 'Classic mobile bottom nav has 4+1 items');

    // Reversible Edit Home Sheet in Classic
    await cdp.eval(`openClassicHorizonEditModal()`);
    await cdp.waitFor('document.getElementById("classic-horizon-edit-modal")?.classList.contains("is-open")');
    await cdp.eval(`previewClassicHorizonPreset('deep-work')`);
    const clPreview = await cdp.eval(`(() => ({
      preset: getClassicAdaptivePrefs().profileId,
      workMins: Number(document.getElementById('focus-duration').value),
      dirty: document.getElementById('classic-horizon-preview-badge')?.dataset?.dirty
    }))()`);
    assert.equal(clPreview.preset, 'deep-work', 'Classic Edit Home Sheet previews Deep Work preset live');
    assert.equal(clPreview.workMins, 50, 'Classic Edit Home Sheet previews 50m Deep Work focus duration');
    assert.equal(clPreview.dirty, '1', 'Classic preview badge indicates unsaved preview');

    // Cancel must revert preset & timer duration cleanly
    await cdp.eval(`closeClassicHorizonEditModal(false)`);
    const clReverted = await cdp.eval(`(() => ({
      open: document.getElementById('classic-horizon-edit-modal').classList.contains('is-open'),
      preset: getClassicAdaptivePrefs().profileId,
      workMins: Number(document.getElementById('focus-duration').value)
    }))()`);
    assert.equal(clReverted.open, false, 'Classic Edit Home Sheet closes on Cancel');
    assert.equal(clReverted.preset, 'balanced', 'Classic Cancel reverts preset back to balanced');
    assert.equal(clReverted.workMins, 25, 'Classic Cancel reverts timer duration back to 25m');

    // Done must save & persist preset across reload
    await cdp.eval(`openClassicHorizonEditModal(); previewClassicHorizonPreset('study'); closeClassicHorizonEditModal(true);`);
    await new Promise((r) => setTimeout(r, 150));
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof getClassicAdaptivePrefs === "function"');
    const clPersisted = await cdp.eval(`getClassicAdaptivePrefs().profileId`);
    assert.equal(clPersisted, 'study', 'Classic Done commits preset across reload');
    // Restore balanced preset for clean subsequent checks
    await cdp.eval(`openClassicHorizonEditModal(); previewClassicHorizonPreset('balanced'); closeClassicHorizonEditModal(true);`);

    // Classic Mobile Modules: Kanban stage tabs, hidden Home, Focus, Notes keyboard guard, Drawer & last view tracking
    await cdp.eval(`switchView('kanban');`);
    const clKanban = await cdp.eval(`(() => {
      const dashDisplay = getComputedStyle(document.getElementById('view-dashboard')).display;
      const counts = {
        all: document.getElementById('cl-kstab-all')?.textContent,
        todo: document.getElementById('cl-kstab-todo')?.textContent,
        inprogress: document.getElementById('cl-kstab-inprogress')?.textContent,
        review: document.getElementById('cl-kstab-review')?.textContent,
        done: document.getElementById('cl-kstab-done')?.textContent,
      };
      setClassicKanbanStage('todo');
      const cols = [...document.querySelectorAll('#kanban-board .kanban-col')].map((c) => ({
        col: c.dataset.col,
        visible: getComputedStyle(c).display !== 'none',
      }));
      return {
        dashDisplay,
        counts,
        cols,
        lastView: localStorage.getItem('nexos_classic_last_view_v1'),
      };
    })()`);
    assert.equal(clKanban.dashDisplay, 'none', 'Classic #view-dashboard is cleanly hidden when Kanban is active');
    assert.equal(clKanban.counts.all, '4', 'Kanban All tab shows 4 tasks');
    assert.equal(clKanban.counts.todo, '2', 'Kanban To Do tab shows 2 tasks');
    assert.equal(clKanban.cols.find((c) => c.col === 'todo').visible, true, 'To Do column visible in todo stage');
    assert.equal(clKanban.cols.find((c) => c.col === 'inprogress').visible, false, 'In Progress column hidden in todo stage');
    assert.equal(clKanban.lastView, 'kanban', 'startupBehavior=last tracking preserved');

    // Classic Focus hides #view-dashboard & shows compact ring
    await cdp.eval(`switchView('pomodoro');`);
    const clFocus = await cdp.eval(`(() => ({
      dashDisplay: getComputedStyle(document.getElementById('view-dashboard')).display,
      ringWidth: Math.round(document.querySelector('#view-pomodoro .pomo-ring-container').getBoundingClientRect().width),
      recentEl: document.getElementById('classic-nav-recent'),
    }))()`);
    assert.equal(clFocus.dashDisplay, 'none', 'Classic #view-dashboard hidden when Focus is active');
    assert.ok(clFocus.ringWidth <= 230, `Classic mobile Focus ring stays compact (${clFocus.ringWidth}px)`);
    assert.equal(clFocus.recentEl, null, 'No Recent DOM appears after view navigation');

    // Classic Keyboard guard on Note input (open note editor -> focus textarea)
    await cdp.eval(`switchView('notes'); openNote('n1'); document.getElementById('note-content').focus();`);
    await new Promise((r) => setTimeout(r, 80));
    const clKb = await cdp.eval(`(() => {
      const openClass = document.body.classList.contains('mob-keyboard-open');
      const navStyle = getComputedStyle(document.getElementById('bottom-nav'));
      const fabStyle = getComputedStyle(document.getElementById('fab'));
      document.activeElement?.blur();
      document.getElementById('note-editor')?.classList.remove('is-open');
      return {
        openClass,
        navPointer: navStyle.pointerEvents,
        fabPointer: fabStyle.pointerEvents,
        fabOpacity: fabStyle.opacity,
      };
    })()`);
    await new Promise((r) => setTimeout(r, 120));
    const clKbCleared = await cdp.eval(`document.body.classList.contains('mob-keyboard-open')`);
    assert.equal(clKb.openClass, true, 'Classic mobile keyboard focus toggles mob-keyboard-open');
    assert.equal(clKb.navPointer, 'none', 'mob-keyboard-open disables pointer events and slides Classic bottom nav offscreen');
    assert.equal(clKb.fabPointer, 'none', 'mob-keyboard-open hides Classic FAB interaction');
    assert.equal(clKb.fabOpacity, '0', 'mob-keyboard-open fades Classic FAB out');
    assert.equal(clKbCleared, false, 'Blurring input clears mob-keyboard-open');

    // Classic Mobile narrow viewports (375x812, 360x740 & 320x700) + Tablet 768x1024 + Desktop 1440x900
    await cdp.eval(`switchView('dashboard');`);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await new Promise((r) => setTimeout(r, 120));
    const clMob375 = await cdp.eval(`(() => {
      const vw = window.innerWidth;
      const homeChips = Array.from(document.querySelectorAll('#view-dashboard .chip-row .chip')).map(el => el.getBoundingClientRect());
      switchView('kanban');
      const stageTabs = Array.from(document.querySelectorAll('#classic-kanban-stage-tabs .stage-tab-btn')).map(el => el.getBoundingClientRect());
      switchView('habits');
      const selHab = getComputedStyle(document.getElementById('new-habit-color'));
      switchView('dashboard');
      return {
        homeMaxRight: Math.max(...homeChips.map(r => Math.round(r.right))),
        tabsMaxRight: Math.max(...stageTabs.map(r => Math.round(r.right))),
        vw,
        selectCentered: selHab.appearance === 'none' && selHab.height === '40px' && selHab.lineHeight === '38px' && selHab.paddingTop === '0px' && selHab.paddingBottom === '0px',
      };
    })()`);
    assert.ok(clMob375.homeMaxRight <= clMob375.vw - 12, `Classic 375px home chips unclipped on right (maxRight=${clMob375.homeMaxRight})`);
    assert.ok(clMob375.tabsMaxRight <= clMob375.vw - 12, `Classic 375px kanban stage tabs unclipped on right (maxRight=${clMob375.tabsMaxRight})`);
    assert.equal(clMob375.selectCentered, true, 'Classic pill select centers text vertically with custom chevron');
    for (const [w, h, mob] of [[360, 740, true], [320, 700, true], [768, 1024, true], [1440, 900, false]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: mob });
      await new Promise((r) => setTimeout(r, 120));
      const ov = await cdp.eval(`(() => ({
        docOv: document.documentElement.scrollWidth - window.innerWidth,
        guideStepsVisible: getComputedStyle(document.querySelector('#guide-card .guide-steps')).display !== 'none',
        recentEl: document.getElementById('classic-nav-recent'),
      }))()`);
      assert.ok(ov.docOv <= 0, `Classic ${w}x${h} has zero horizontal overflow (got ${ov.docOv})`);
      assert.equal(ov.recentEl, null, `Classic ${w}x${h} has no Recent sidebar DOM`);
      if (w >= 1440) {
        assert.equal(ov.guideStepsVisible, true, 'Classic desktop 1440x900 restores expanded Getting Started steps cleanly after mobile resize');
      }
    }

    // =========================================================================
    // 2. ENTERPRISE MOBILE + DESKTOP HORIZON VERIFICATION
    // =========================================================================
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: `${base}/enterprise` });
    await cdp.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && document.getElementById("dash-priorities-list")?.children?.length > 0');
    await new Promise((r) => setTimeout(r, 180));

    const entHome = await cdp.eval(`(() => {
      const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
      const topbar = box('.topbar');
      const priorities = box('#ent-dashboard-grid [data-widget="tasks"]');
      const askForm = document.getElementById('ent-mobile-ask-form');
      const kpiStyle = getComputedStyle(document.querySelector('#pane-dashboard .kpi-grid'));
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        recentEl: document.getElementById('ent-nav-recent'),
        hasPinned: Boolean(document.getElementById('ent-nav-pinned')),
        askVisible: Boolean(askForm && getComputedStyle(askForm).display !== 'none'),
        prioritiesBelowTopbar: priorities && topbar ? Math.round(priorities.top - topbar.bottom) : 9999,
        kpiCols: kpiStyle.gridTemplateColumns.split(' ').filter(Boolean).length,
      };
    })()`);
    assert.ok(entHome.overflow <= 0, `Enterprise 390x844 zero horizontal overflow (got ${entHome.overflow})`);
    assert.equal(entHome.recentEl, null, 'Enterprise sidebar Recent section is absent');
    assert.equal(entHome.hasPinned, false, 'Enterprise sidebar Pinned section is removed');
    assert.equal(entHome.askVisible, true, 'Enterprise mobile home quick NexAI ask bar is visible');
    assert.ok(entHome.prioritiesBelowTopbar <= 330, `Enterprise mobile priorities visible early (${entHome.prioritiesBelowTopbar}px below topbar)`);
    assert.equal(entHome.kpiCols, 2, 'Enterprise mobile KPI grid uses 2 columns');

    // Verify Enterprise mobile quick-ask routes query cleanly into NexAI composer & triggers send
    const entAskRoute = await cdp.eval(`(() => {
      const origSend = window.sendAIChatMessage;
      let called = 0;
      window.sendAIChatMessage = () => { called++; };
      try {
        const inp = document.getElementById('ent-mobile-ask-input');
        inp.value = 'Summarize my Horizon sprint';
        askEnterpriseFromHome({ preventDefault() {} });
        return {
          called,
          aiPaneActive: document.getElementById('pane-ai')?.classList.contains('active'),
          aiVal: document.getElementById('ai-chat-input')?.value,
          mobileValAfter: inp.value,
        };
      } finally {
        window.sendAIChatMessage = origSend;
      }
    })()`);
    assert.equal(entAskRoute.called, 1, 'Enterprise home quick-ask dispatches message to sendAIChatMessage');
    assert.equal(entAskRoute.aiPaneActive, true, 'Enterprise home quick-ask opens NexAI view');
    assert.equal(entAskRoute.aiVal, 'Summarize my Horizon sprint', 'Enterprise quick-ask transfers query text');
    assert.equal(entAskRoute.mobileValAfter, '', 'Enterprise quick-ask clears mobile home input');
    await cdp.eval(`switchNexusView('dashboard');`);

    // Reversible Enterprise Edit Home Sheet
    await cdp.eval(`openEnterpriseEditHomeSheet();`);
    await cdp.waitFor('document.getElementById("modal-ent-edit-home")?.classList.contains("open")');
    await new Promise((r) => setTimeout(r, 100));
    await cdp.eval(`previewEnterpriseHorizonPreset('deep-work');`);
    const entPreview = await cdp.eval(`(() => {
      const card = document.querySelector('#modal-ent-edit-home .ent-horizon-sheet').getBoundingClientRect();
      const foot = document.querySelector('#modal-ent-edit-home .ent-horizon-footer').getBoundingClientRect();
      const row = document.querySelector('#modal-ent-edit-home .ent-settings-list-row');
      const rowRect = row ? row.getBoundingClientRect() : null;
      const actRect = row ? row.querySelector('.ent-row-actions')?.getBoundingClientRect() : null;
      return {
        preset: getEnterpriseAdaptivePrefs().profileId,
        workMins: Number(document.getElementById('cfg-focus-min').value),
        footFits: foot.bottom <= window.innerHeight + 1,
        cardH: card.height,
        rowAligned: Boolean(rowRect && actRect && actRect.right <= rowRect.right + 1),
      };
    })()`);
    assert.equal(entPreview.preset, 'deep-work', 'Enterprise Edit Home previews deep-work preset');
    assert.equal(entPreview.workMins, 50, 'Enterprise Edit Home previews 50m deep-work focus duration');
    assert.equal(entPreview.footFits, true, 'Enterprise Edit Home footer fits within mobile viewport');
    assert.equal(entPreview.rowAligned, true, 'Enterprise Edit Home widget controls fit cleanly inside row card');

    await cdp.eval(`closeEnterpriseEditHomeSheet(false);`);
    const entReverted = await cdp.eval(`(() => ({
      open: document.getElementById('modal-ent-edit-home').classList.contains('open'),
      preset: getEnterpriseAdaptivePrefs().profileId,
      workMins: Number(document.getElementById('cfg-focus-min').value),
    }))()`);
    assert.equal(entReverted.open, false, 'Enterprise Edit Home closes on Cancel');
    assert.equal(entReverted.preset, 'balanced', 'Enterprise Cancel reverts preset back to balanced');
    assert.equal(entReverted.workMins, 25, 'Enterprise Cancel reverts timer duration back to 25m');

    await cdp.eval(`openEnterpriseEditHomeSheet(); previewEnterpriseHorizonPreset('study'); closeEnterpriseEditHomeSheet(true);`);
    await new Promise((r) => setTimeout(r, 150));
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof getEnterpriseAdaptivePrefs === "function"');
    const entPersisted = await cdp.eval(`getEnterpriseAdaptivePrefs().profileId`);
    assert.equal(entPersisted, 'study', 'Enterprise Done commits preset across reload');
    await cdp.eval(`openEnterpriseEditHomeSheet(); previewEnterpriseHorizonPreset('balanced'); closeEnterpriseEditHomeSheet(true);`);

    // Enterprise Mobile Modules: Kanban stage tabs, Focus Exit Zen suppression, Keyboard guard, narrow viewports
    await cdp.eval(`switchNexusView('kanban');`);
    const entKanban = await cdp.eval(`(() => {
      setEnterpriseKanbanStage('todo');
      const cols = [...document.querySelectorAll('#pane-kanban .kanban-column')].map((c) => ({
        col: c.dataset.stage || c.dataset.col || c.id,
        visible: getComputedStyle(c).display !== 'none',
      }));
      const idSpan = document.querySelector('#pane-kanban .task-card-meta-bar > span:last-child');
      return {
        allBadge: document.getElementById('ent-kstab-all')?.textContent,
        todoBadge: document.getElementById('ent-kstab-todo')?.textContent,
        cols,
        idHidden: !idSpan || getComputedStyle(idSpan).display === 'none',
        lastView: localStorage.getItem('nexos_ent_last_view_v1'),
      };
    })()`);
    assert.equal(entKanban.allBadge, '4', 'Enterprise Kanban All stage tab shows 4');
    assert.equal(entKanban.todoBadge, '2', 'Enterprise Kanban To Do stage tab shows 2');
    assert.equal(entKanban.cols.filter((c) => c.visible).length, 1, 'Enterprise Kanban todo stage displays single column');
    assert.equal(entKanban.idHidden, true, 'Mobile hides debug ID tag in Enterprise Kanban cards');
    assert.equal(entKanban.lastView, 'kanban', 'Enterprise last view saved properly');

    await cdp.eval(`switchNexusView('focus');`);
    const entFocus = await cdp.eval(`(() => {
      const exitBtn = document.querySelector('#pane-focus .zen-exit-btn');
      return {
        zenBody: document.body.classList.contains('zen-mode'),
        exitDisplay: exitBtn ? getComputedStyle(exitBtn).display : 'missing',
        recentEl: document.getElementById('ent-nav-recent'),
      };
    })()`);
    assert.equal(entFocus.zenBody, false, 'Not in zen mode initially');
    assert.equal(entFocus.exitDisplay, 'none', 'Exit Zen Mode button stays hidden outside zen-mode on mobile');
    assert.equal(entFocus.recentEl, null, 'Enterprise Recent remains absent after navigating views');

    // Enterprise keyboard guard
    await cdp.eval(`switchNexusView('ai'); document.getElementById('ai-chat-input').focus();`);
    await new Promise((r) => setTimeout(r, 80));
    const entKb = await cdp.eval(`(() => {
      const openClass = document.body.classList.contains('mob-keyboard-open');
      const navPointer = getComputedStyle(document.getElementById('mobile-bottom-nav')).pointerEvents;
      document.activeElement?.blur();
      return { openClass, navPointer };
    })()`);
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(entKb.openClass, true, 'Enterprise mobile AI composer focus activates mob-keyboard-open');
    assert.equal(entKb.navPointer, 'none', 'Enterprise mob-keyboard-open disables and hides mobile bottom nav');

    await cdp.eval(`switchNexusView('dashboard');`);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await new Promise((r) => setTimeout(r, 140));
    const entMob375 = await cdp.eval(`(() => {
      const vw = window.innerWidth;
      const quickChips = Array.from(document.querySelectorAll('#pane-dashboard .quick-action-chip')).map(el => el.getBoundingClientRect()).filter(r => r.width > 0);
      switchNexusView('kanban');
      const entTabs = Array.from(document.querySelectorAll('#ent-kanban-stage-tabs .ent-stage-tab-btn')).map(el => el.getBoundingClientRect());
      switchNexusView('dashboard');
      return {
        vw,
        quickMaxRight: Math.max(...quickChips.map(r => Math.round(r.right))),
        tabsMaxRight: Math.max(...entTabs.map(r => Math.round(r.right))),
      };
    })()`);
    assert.ok(entMob375.quickMaxRight <= entMob375.vw - 12, `Enterprise 375px quick actions unclipped on right (maxRight=${entMob375.quickMaxRight})`);
    assert.ok(entMob375.tabsMaxRight <= entMob375.vw - 12, `Enterprise 375px kanban stage tabs unclipped on right (maxRight=${entMob375.tabsMaxRight})`);
    for (const [w, h, mob] of [[360, 740, true], [320, 700, true], [768, 1024, true], [1440, 900, false]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: mob });
      await new Promise((r) => setTimeout(r, 120));
      const ov = await cdp.eval(`document.documentElement.scrollWidth - window.innerWidth`);
      assert.ok(ov <= 0, `Enterprise ${w}x${h} zero horizontal overflow (got ${ov})`);
      if (w >= 1440) {
        const desktopAskHidden = await cdp.eval(`getComputedStyle(document.getElementById('ent-mobile-ask-form')).display === 'none'`);
        assert.equal(desktopAskHidden, true, 'Enterprise mobile ask bar stays hidden on 1440px desktop');
      }
    }

    assert.deepEqual(cdp.errors, [], 'Zero uncaught runtime errors across NexOS 5.1.0 CDP suite');
    assert.deepEqual(cdp.badNet, [], 'Zero unexpected HTTP >=400 errors across NexOS 5.1.0 CDP suite');
    console.log('NexOS 5.1.0 CDP browser verification passed.');
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch (_) {}
    await new Promise((r) => setTimeout(r, 200));
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 3 }); } catch (_) {}
    await cleanupServer();
  }
}

(async function main() {
  runReleaseAndUnitChecks();
  await runBrowserAndServerSuite();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
