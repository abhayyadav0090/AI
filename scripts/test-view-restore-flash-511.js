const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const classicHtml = read('public/index.html');
const enterpriseHtml = read('public/enterprise.html');
const classicApp = read('public/app.js');

function extractScript(html, marker) {
  const blocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  const found = blocks.find((m) => m[1].includes(marker));
  assert.ok(found, 'Expected early boot script containing ' + marker);
  return found[1];
}

function makeElement(id, classes) {
  const values = new Set(classes || []);
  const attrs = {};
  return {
    id, dataset: {}, attrs, textContent: '',
    classList: {
      add: (v) => values.add(v),
      remove: (v) => values.delete(v),
      contains: (v) => values.has(v),
      toggle: (v, force) => {
        const next = force === undefined ? !values.has(v) : Boolean(force);
        if (next) values.add(v); else values.delete(v);
        return next;
      }
    },
    setAttribute(k, v) { attrs[k] = v; },
    removeAttribute(k) { delete attrs[k]; },
    getAttribute(k) { return attrs[k]; }
  };
}

function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    _map: map,
  };
}

function runBoot({ script, sessionKey, legacyKey, sessionView, legacyView, navType = 'reload', search = '' }) {
  const root = makeElement('html');
  root.style = { setProperty() {} };
  const styleNodes = [];
  const listeners = {};
  const ids = {};
  const isClassic = script.includes('classicViewLabels');
  const viewNames = isClassic
    ? ['dashboard', 'kanban', 'pomodoro', 'habits', 'notes', 'analytics', 'ai', 'study']
    : ['dashboard', 'kanban', 'calendar', 'focus', 'habits', 'notes', 'analytics', 'ai', 'study'];
  viewNames.forEach((name) => {
    ids[(isClassic ? 'view-' : 'pane-') + name] = makeElement(name, name === 'dashboard' ? ['active'] : []);
  });
  ids.breadcrumb = makeElement('breadcrumb');
  ids['topbar-view-title'] = makeElement('topbar-view-title');
  const nav = viewNames.map((name) => {
    const el = makeElement(name, name === 'dashboard' ? ['active'] : []);
    el.dataset.view = name;
    return el;
  });
  const bnav = viewNames.filter((n) => n !== 'study').map((name) => {
    const el = makeElement(name);
    el.dataset.bnav = name;
    return el;
  });
  const mobile = ['dashboard', 'kanban', 'focus', 'notes', 'more', 'study'].map((name) => {
    const el = makeElement(name);
    el.dataset.view = name;
    return el;
  });
  const doc = {
    documentElement: root,
    body: makeElement('body'),
    title: 'NexOS',
    head: { appendChild: (el) => styleNodes.push(el) },
    createElement: () => ({ id: '', textContent: '' }),
    addEventListener: (name, fn) => { (listeners[name] ||= []).push(fn); },
    getElementById: (id) => ids[id] || null,
    querySelectorAll: (selector) => {
      if (selector === '.view') return viewNames.map((n) => ids['view-' + n]).filter(Boolean);
      if (selector === '.view-pane') return viewNames.map((n) => ids['pane-' + n]).filter(Boolean);
      if (selector === '.nav-item' || selector === '.sidebar-nav .nav-btn') return nav;
      if (selector === '[data-bnav]') return bnav;
      if (selector === '.mob-nav-item') return mobile;
      return [];
    }
  };
  const ls = makeStorage(legacyView ? { [legacyKey]: legacyView } : {});
  const ss = makeStorage(sessionView ? { [sessionKey]: sessionView } : {});
  const win = {
    matchMedia: () => ({ matches: true }),
    location: { search },
    performance: { getEntriesByType: (t) => (t === 'navigation' ? [{ type: navType }] : []) },
  };
  const context = {
    document: doc,
    window: win,
    localStorage: ls,
    sessionStorage: ss,
    matchMedia: () => ({ matches: true }),
    Math, JSON, Object, String,
  };
  vm.runInNewContext(script, context);
  return { doc, root, styleNodes, listeners, ids, nav, mobile, ls, ss };
}

const classicScript = extractScript(classicHtml, 'classicViewLabels');
const enterpriseScript = extractScript(enterpriseHtml, "labels = { dashboard: 'Dashboard'");

// 1) Reload with sessionStorage set -> synchronous pre-paint view restoration with zero Home flash
{
  const classic = runBoot({ script: classicScript, sessionKey: 'nexos_session_view_classic_v1', legacyKey: 'nexos_last_view_classic_v1', sessionView: 'habits', navType: 'reload' });
  assert.strictEqual(classic.root.attrs['data-nexos-boot-view'], 'habits', 'Classic sets boot view on reload before body paint');
  assert.match(classic.styleNodes[0].textContent, /#view-dashboard\.active\{display:none!important\}/, 'Classic hides default Dashboard on reload');
  assert.match(classic.styleNodes[0].textContent, /#view-habits\{display:block!important/, 'Classic reveals reloaded view before hydration');
  classic.listeners.DOMContentLoaded[0]();
  assert.ok(classic.ids['view-habits'].classList.contains('active'), 'Classic activates reloaded page before async startup');
  assert.ok(!classic.ids['view-dashboard'].classList.contains('active'), 'Classic removes Dashboard active class');
  assert.strictEqual(classic.root.attrs['data-nexos-boot-view'], undefined, 'Classic releases boot CSS handoff after activation');

  const enterprise = runBoot({ script: enterpriseScript, sessionKey: 'nexos_session_view_enterprise_v1', legacyKey: 'nexos_last_view_enterprise_v1', sessionView: 'habits', navType: 'reload' });
  assert.strictEqual(enterprise.root.attrs['data-nexos-boot-view'], 'habits', 'Enterprise sets boot view on reload before body paint');
  assert.match(enterprise.styleNodes[0].textContent, /#pane-dashboard\.active\{display:none!important\}/, 'Enterprise hides default Dashboard on reload');
  assert.match(enterprise.styleNodes[0].textContent, /#pane-habits\{display:block!important/, 'Enterprise reveals reloaded view before hydration');
  enterprise.listeners.DOMContentLoaded[0]();
  assert.ok(enterprise.ids['pane-habits'].classList.contains('active'), 'Enterprise activates reloaded page before async startup');
  assert.ok(!enterprise.ids['pane-dashboard'].classList.contains('active'), 'Enterprise removes Dashboard active class');
  assert.strictEqual(enterprise.doc.title, 'Habit Mastery · NexOS Enterprise', 'Enterprise title reflects restored view');

  const classicStudy = runBoot({ script: classicScript, sessionKey: 'nexos_session_view_classic_v1', legacyKey: 'nexos_last_view_classic_v1', sessionView: 'study', navType: 'reload' });
  assert.match(classicStudy.styleNodes[0].textContent, /Restoring Study Studio/, 'Classic Study Studio gets restoring placeholder on reload');
  assert.strictEqual(classicStudy.root.attrs['data-nexos-boot-view'], 'study', 'Classic retains Study boot mask until Study mounts');
}

// 2) Fresh navigation, back_forward, legacy localStorage leftover & ?study=revision -> MUST open Home (never stale module)
{
  for (const navType of ['navigate', 'back_forward']) {
    const clFresh = runBoot({ script: classicScript, sessionKey: 'nexos_session_view_classic_v1', legacyKey: 'nexos_last_view_classic_v1', sessionView: 'habits', legacyView: 'focus', navType });
    assert.strictEqual(clFresh.root.attrs['data-nexos-boot-view'], undefined, `Classic ${navType} leaves boot view unset (opens Home)`);
    assert.strictEqual(clFresh.styleNodes.length, 0, `Classic ${navType} injects no override style`);
    assert.strictEqual(clFresh.ss.getItem('nexos_session_view_classic_v1'), null, `Classic ${navType} clears transient session view`);
    assert.strictEqual(clFresh.ls.getItem('nexos_last_view_classic_v1'), null, `Classic ${navType} scrubs legacy localStorage key`);

    const entFresh = runBoot({ script: enterpriseScript, sessionKey: 'nexos_session_view_enterprise_v1', legacyKey: 'nexos_last_view_enterprise_v1', sessionView: 'focus', legacyView: 'habits', navType });
    assert.strictEqual(entFresh.root.attrs['data-nexos-boot-view'], undefined, `Enterprise ${navType} leaves boot view unset (opens Home)`);
    assert.strictEqual(entFresh.styleNodes.length, 0, `Enterprise ${navType} injects no override style`);
    assert.strictEqual(entFresh.ss.getItem('nexos_session_view_enterprise_v1'), null, `Enterprise ${navType} clears transient session view`);
    assert.strictEqual(entFresh.ls.getItem('nexos_last_view_enterprise_v1'), null, `Enterprise ${navType} scrubs legacy localStorage key`);
  }

  const deepLinkReload = runBoot({ script: classicScript, sessionKey: 'nexos_session_view_classic_v1', legacyKey: 'nexos_last_view_classic_v1', sessionView: 'habits', navType: 'reload', search: '?study=revision' });
  assert.strictEqual(deepLinkReload.root.attrs['data-nexos-boot-view'], undefined, 'Revision deep link skips cached module mask even on reload');

  for (const pwaSearch of ['?source=pwa', '?utm_source=homescreen']) {
    const pwaClassic = runBoot({ script: classicScript, sessionKey: 'nexos_session_view_classic_v1', legacyKey: 'nexos_last_view_classic_v1', sessionView: 'notes', legacyView: 'habits', navType: 'navigate', search: pwaSearch });
    assert.strictEqual(pwaClassic.root.attrs['data-nexos-boot-view'], undefined, `Classic PWA launch (${pwaSearch}) opens Home`);
    assert.strictEqual(pwaClassic.ss.getItem('nexos_session_view_classic_v1'), null, `Classic PWA launch (${pwaSearch}) clears transient view`);

    const pwaEnt = runBoot({ script: enterpriseScript, sessionKey: 'nexos_session_view_enterprise_v1', legacyKey: 'nexos_last_view_enterprise_v1', sessionView: 'focus', legacyView: 'notes', navType: 'navigate', search: pwaSearch });
    assert.strictEqual(pwaEnt.root.attrs['data-nexos-boot-view'], undefined, `Enterprise PWA launch (${pwaSearch}) opens Home`);
    assert.strictEqual(pwaEnt.ss.getItem('nexos_session_view_enterprise_v1'), null, `Enterprise PWA launch (${pwaSearch}) clears transient view`);
  }
}

assert.match(classicApp, /restoreClassicLastView\(\)/, 'Existing authenticated Classic restore remains as hydration handoff');
assert.match(read('public/enterprise.js'), /restoreEnterpriseLastView\(\)/, 'Existing authenticated Enterprise restore remains as hydration handoff');

// 3) Real Chrome Headless CDP Browser Acceptance Suite (Launch -> Home, Reload -> Exact View w/ 0 Flash)
async function runBrowserSuite() {
  if (process.env.NEXOS_SKIP_BROWSER === '1') {
    console.log('Launch-vs-reload Chrome CDP checks skipped (NEXOS_SKIP_BROWSER=1).');
    return;
  }
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const browserPath = candidates.find((p) => fs.existsSync(p));
  if (!browserPath) {
    console.log('Launch-vs-reload Chrome CDP checks skipped (Chrome/Edge binary not found).');
    return;
  }

  const http = require('node:http');
  const os = require('node:os');
  const { spawn } = require('node:child_process');
  const jwt = require('jsonwebtoken');
  const mongoose = require('mongoose');
  const app = require(path.join(__dirname, '..', 'server.js'));

  const { User, UserState, Chat, PushPreference, StudyDocument } = mongoose.models;
  const orig = {
    uf: User.findById, sf: UserState.findOne, sc: UserState.create, su: UserState.findOneAndUpdate,
    cf: Chat.find, pf: PushPreference.findOne, sdf: StudyDocument && StudyDocument.find,
  };
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'nexos-view-restore-511-secret';
  const uid = '507f1f77bcf86cd799439511';
  const todayStr = new Date().toISOString().slice(0, 10);
  const userDocs = new Map([[uid, {
    _id: 'st-511', userId: uid, rev: 1, updatedAt: new Date(),
    data: {
      tasks: [{ id: 'vr-t1', title: 'Keep task safe across reload', col: 'todo', priority: 'high', due: todayStr, created: Date.now() }],
      habits: [{ id: 'vr-h1', name: 'Read daily', color: '#4285F4', checks: { [todayStr]: true }, streak: 4, goal: 7 }],
      notes: [{ id: 'vr-n1', title: 'Session Note', content: 'Preserved note body.', tags: [], pinned: false, created: Date.now() }],
      pomodoroLog: [{ date: todayStr, minutes: 25 }],
      seeded: true,
      profile: { goal: 'projects', at: Date.now() - 86400000 },
    },
  }]]);

  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
  User.findById = () => ({ select() { return this; }, async lean() { return { _id: uid, name: 'Reload Tester', email: 'reload@nexos.test', picture: '' }; } });
  UserState.findOne = () => ({ select() { return this; }, async lean() { return userDocs.get(uid) || null; } });
  UserState.create = async (p) => { const d = { _id: 'st-' + uid, userId: uid, rev: 1, updatedAt: new Date(), data: p.data }; userDocs.set(uid, d); return d; };
  UserState.findOneAndUpdate = (f, u) => ({
    select() { return this; },
    async lean() { const prev = userDocs.get(uid) || { rev: 0 }; const next = { ...prev, rev: prev.rev + 1, updatedAt: new Date(), data: u.$set.data }; userDocs.set(uid, next); return next; },
  });
  Chat.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, async lean() { return []; } });
  PushPreference.findOne = () => ({ select() { return this; }, async lean() { return { enabled: true, reminderTime: '09:00' }; } });
  if (StudyDocument) StudyDocument.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, async lean() { return []; } });

  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const token = jwt.sign({ id: uid }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexos-vr-cdp-'));
  const port = 19950 + Math.floor(Math.random() * 400);
  const proc = spawn(browserPath, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, 'about:blank',
  ], { stdio: 'ignore' });

  async function getWs(targetPort) {
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) {
      try {
        const list = await fetch(`http://127.0.0.1:${targetPort}/json/list`).then((r) => r.json());
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 60));
    }
    throw new Error('Chrome DevTools failed to start');
  }
  function makeCdp(wsUrl) {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pend = new Map();
    const errs = [];
    const badNet = [];
    const ready = new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && pend.has(m.id)) {
        const { resolve, reject } = pend.get(m.id); pend.delete(m.id);
        if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        errs.push(m.params?.exceptionDetails?.exception?.description || 'Uncaught error');
      } else if (m.method === 'Network.responseReceived') {
        const r = m.params?.response;
        if (r && r.url.startsWith(base) && r.status >= 400) badNet.push(`${r.status} ${r.url}`);
      }
    });
    const send = async (method, params = {}) => {
      await ready;
      const id = ++seq;
      return new Promise((resolve, reject) => { pend.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
    };
    const evalJs = async (expr) => {
      const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      return res.result?.value;
    };
    const waitFor = async (pred, ms = 10000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if (await evalJs(`Boolean(${pred})`)) return; await new Promise((r) => setTimeout(r, 35)); }
      throw new Error(`Timeout waiting for ${pred}`);
    };
    return { send, evalJs, eval: evalJs, waitFor, errs, badNet, close: () => { try { ws.close(); } catch (_) {} } };
  }

  let cdp;
  let cdp2;
  try {
    const probeSource = `(() => {
        window.__nexVrProbe = {
          bootViewAtHead: null,
          bootStyleInjected: false,
          sawDashboardVisible: false,
          sawDashboardId: null,
        };
        const obs = new MutationObserver(() => {
          const bv = document.documentElement && document.documentElement.getAttribute('data-nexos-boot-view');
          if (bv && !window.__nexVrProbe.bootViewAtHead) window.__nexVrProbe.bootViewAtHead = bv;
          if (document.getElementById('nexos-view-boot-style')) window.__nexVrProbe.bootStyleInjected = true;
          const d = document.getElementById('view-dashboard') || document.getElementById('pane-dashboard');
          if (d && d.classList.contains('active')) {
            const cs = getComputedStyle(d);
            if (cs.display !== 'none') {
              window.__nexVrProbe.sawDashboardVisible = true;
              window.__nexVrProbe.sawDashboardId = d.id;
            }
          }
        });
        obs.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-nexos-boot-view'] });
      })();`;

    async function attachTarget(targetId, androidPwa = false) {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
      const tab = list.find((t) => t.id === targetId && t.webSocketDebuggerUrl);
      if (!tab) throw new Error('Target DevTools socket not found');
      const client = makeCdp(tab.webSocketDebuggerUrl);
      await client.send('Page.enable');
      await client.send('Runtime.enable');
      await client.send('Network.enable');
      await client.send('Page.addScriptToEvaluateOnNewDocument', { source: probeSource });
      if (androidPwa) {
        await client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
        await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        await client.send('Emulation.setUserAgentOverride', {
          userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        });
      }
      return client;
    }

    cdp = makeCdp(await getWs(port));
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Network.setCookie', { name: 'token', value: token, url: base, httpOnly: true });

    // Early-paint telemetry injected before every page document parses
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: probeSource });

    // Verify SW script updated to nexos-shell-v541
    const swRes = await fetch(`${base}/sw.js`).then((r) => r.text());
    assert.ok(swRes.includes("const CACHE = 'nexos-shell-v541'"), 'SW cache namespace is nexos-shell-v541');

    // ─── CLASSIC ACCEPTANCE MATRIX ───
    // Simulate legacy durable 5.1.1 localStorage value before fresh launch: must STILL open Home!
    await cdp.send('Page.navigate', { url: `${base}/` });
    await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && typeof stateLoadedOk !== "undefined" && stateLoadedOk');
    await cdp.eval(`localStorage.setItem('nexos_last_view_classic_v1', 'habits');`);
    await cdp.send('Page.navigate', { url: `${base}/` });
    await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    const clFresh = await cdp.eval(`({
      dashActive: document.getElementById('view-dashboard').classList.contains('active'),
      legacyCleared: localStorage.getItem('nexos_last_view_classic_v1') === null,
      tasksOk: state.tasks.some(t => t.id === 'vr-t1'),
      habitsOk: state.habits.some(h => h.id === 'vr-h1'),
      notesOk: state.notes.some(n => n.id === 'vr-n1'),
    })`);
    assert.equal(clFresh.dashActive, true, 'Classic fresh launch opens Home even if legacy last_view was present');
    assert.equal(clFresh.legacyCleared, true, 'Classic fresh launch scrubs legacy localStorage view key');
    assert.equal(clFresh.tasksOk && clFresh.habitsOk && clFresh.notesOk, true, 'User workspace data intact');

    // Navigate to Habits -> Reload -> Habits restored with zero Home flash
    await cdp.eval(`switchView('habits')`);
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    const clHabitsReload = await cdp.eval(`({
      activeId: document.querySelector('.view.active')?.id,
      crumb: document.getElementById('breadcrumb')?.textContent,
      zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
      bootAttr: window.__nexVrProbe.bootViewAtHead,
      habitsOk: state.habits.some(h => h.id === 'vr-h1'),
    })`);
    assert.equal(clHabitsReload.activeId, 'view-habits', 'Classic reload preserves Habits');
    assert.equal(clHabitsReload.zeroHomeFlash, true, 'Classic Habits reload had ZERO visible Home flash');
    assert.equal(clHabitsReload.bootAttr, 'habits', 'Classic set synchronous head boot attr for Habits');
    assert.equal(clHabitsReload.habitsOk, true, 'User habits remain untouched');

    // Navigate to Focus -> Reload -> Focus restored with zero Home flash
    await cdp.eval(`switchView('pomodoro')`);
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    const clFocusReload = await cdp.eval(`({
      activeId: document.querySelector('.view.active')?.id,
      zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
      bootAttr: window.__nexVrProbe.bootViewAtHead,
    })`);
    assert.equal(clFocusReload.activeId, 'view-pomodoro', 'Classic reload preserves Focus');
    assert.equal(clFocusReload.zeroHomeFlash, true, 'Classic Focus reload had ZERO visible Home flash');
    assert.equal(clFocusReload.bootAttr, 'pomodoro', 'Classic set synchronous head boot attr for Focus');

    // Navigate to Study Studio -> Reload -> Study Studio restored with zero Home flash
    await cdp.eval(`openStudyStudio()`);
    await cdp.waitFor('document.getElementById("nexos-study-modal")?.dataset.open === "1"');
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof NexStudy !== "undefined" && document.getElementById("nexos-study-modal")?.dataset.open === "1" && stateLoadedOk');
    const clStudyReload = await cdp.eval(`({
      activeId: document.querySelector('.view.active')?.id,
      studyOpen: document.getElementById('nexos-study-modal')?.dataset.open,
      zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
      bootAttr: window.__nexVrProbe.bootViewAtHead,
    })`);
    assert.equal(clStudyReload.activeId, 'view-study', 'Classic reload preserves Study Studio view');
    assert.equal(clStudyReload.studyOpen, '1', 'Classic reload opens Study Studio');
    assert.equal(clStudyReload.zeroHomeFlash, true, 'Classic Study Studio reload had ZERO visible Home flash');

    // Fresh open after closing / opening a new tab (fresh Target with separate sessionStorage!) -> MUST open Home!
    const { targetId } = await cdp.send('Target.createTarget', { url: `${base}/` });
    const cdpList = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
    const tab2 = cdpList.find((t) => t.id === targetId && t.webSocketDebuggerUrl);
    cdp2 = makeCdp(tab2.webSocketDebuggerUrl);
    await cdp2.send('Page.enable');
    await cdp2.send('Runtime.enable');
    await cdp2.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    const newTabRes = await cdp2.eval(`({ activeId: document.querySelector('.view.active')?.id })`);
    assert.equal(newTabRes.activeId, 'view-dashboard', 'Opening Classic in a new tab/closed-app relaunch starts on Home');
    await cdp.send('Target.closeTarget', { targetId });
    cdp2.close(); cdp2 = null;

    // Fresh top-level navigate in SAME tab & browser back/forward from /privacy.html -> opens Home cleanly without forced stale view
    await cdp.send('Page.navigate', { url: `${base}/` });
    await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    assert.equal(await cdp.eval(`document.querySelector('.view.active')?.id`), 'view-dashboard', 'Fresh top-level navigation to / opens Home');
    await cdp.send('Page.navigate', { url: `${base}/privacy.html` });
    await cdp.waitFor('document.readyState === "complete"');
    await cdp.eval(`history.back()`);
    await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    assert.equal(await cdp.eval(`document.querySelector('.view.active')?.id`), 'view-dashboard', 'Browser back stays sensibly on Home without forcing stale view');

    // ─── ENTERPRISE ACCEPTANCE MATRIX ───
    await cdp.send('Page.navigate', { url: `${base}/enterprise` });
    await cdp.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
    await cdp.eval(`localStorage.setItem('nexos_last_view_enterprise_v1', 'habits');`);
    await cdp.send('Page.navigate', { url: `${base}/enterprise` });
    await cdp.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
    const entFresh = await cdp.eval(`({
      dashActive: document.getElementById('pane-dashboard').classList.contains('active'),
      legacyCleared: localStorage.getItem('nexos_last_view_enterprise_v1') === null,
      tasksOk: state.tasks.some(t => t.id === 'vr-t1'),
      notesOk: state.notes.some(n => n.id === 'vr-n1'),
    })`);
    assert.equal(entFresh.dashActive, true, 'Enterprise fresh launch opens Home even with legacy key');
    assert.equal(entFresh.legacyCleared, true, 'Enterprise fresh launch scrubs legacy localStorage view key');
    assert.equal(entFresh.tasksOk && entFresh.notesOk, true, 'Enterprise user workspace data intact');

    // Navigate to Habits -> Reload -> Habits restored with zero Home flash
    await cdp.eval(`switchNexusView('habits')`);
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
    const entHabitsReload = await cdp.eval(`({
      activeId: document.querySelector('.view-pane.active')?.id,
      title: document.title,
      zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
      bootAttr: window.__nexVrProbe.bootViewAtHead,
    })`);
    assert.equal(entHabitsReload.activeId, 'pane-habits', 'Enterprise reload preserves Habits');
    assert.equal(entHabitsReload.zeroHomeFlash, true, 'Enterprise Habits reload had ZERO visible Home flash');
    assert.equal(entHabitsReload.bootAttr, 'habits', 'Enterprise set synchronous head boot attr for Habits');

    // Navigate to Focus -> Reload -> Focus restored with zero Home flash
    await cdp.eval(`switchNexusView('focus')`);
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
    const entFocusReload = await cdp.eval(`({
      activeId: document.querySelector('.view-pane.active')?.id,
      zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
      bootAttr: window.__nexVrProbe.bootViewAtHead,
    })`);
    assert.equal(entFocusReload.activeId, 'pane-focus', 'Enterprise reload preserves Focus');
    assert.equal(entFocusReload.zeroHomeFlash, true, 'Enterprise Focus reload had ZERO visible Home flash');
    assert.equal(entFocusReload.bootAttr, 'focus', 'Enterprise set synchronous head boot attr for Focus');

    // Navigate to Study Studio -> Reload -> Study Studio restored with zero Home flash
    await cdp.eval(`openStudyStudio()`);
    await cdp.waitFor('document.getElementById("nexos-study-modal")?.dataset.open === "1"');
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof NexStudy !== "undefined" && document.getElementById("nexos-study-modal")?.dataset.open === "1" && enterpriseSession.ready');
    const entStudyReload = await cdp.eval(`({
      activeId: document.querySelector('.view-pane.active')?.id,
      studyOpen: document.getElementById('nexos-study-modal')?.dataset.open,
      zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
    })`);
    assert.equal(entStudyReload.activeId, 'pane-study', 'Enterprise reload preserves Study Studio');
    assert.equal(entStudyReload.studyOpen, '1', 'Enterprise reload mounts Study Studio');
    assert.equal(entStudyReload.zeroHomeFlash, true, 'Enterprise Study reload had ZERO visible Home flash');

    // New tab / fresh launch on Enterprise -> Home
    const { targetId: entTabId } = await cdp.send('Target.createTarget', { url: `${base}/enterprise` });
    const cdpList2 = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
    const tabEnt = cdpList2.find((t) => t.id === entTabId && t.webSocketDebuggerUrl);
    cdp2 = makeCdp(tabEnt.webSocketDebuggerUrl);
    await cdp2.send('Page.enable');
    await cdp2.send('Runtime.enable');
    await cdp2.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
    assert.equal(await cdp2.eval(`document.querySelector('.view-pane.active')?.id`), 'pane-dashboard', 'Opening Enterprise in a new tab starts on Home');
    await cdp.send('Target.closeTarget', { targetId: entTabId });
    cdp2.close(); cdp2 = null;

    // Service-worker controlled cache check (acceptance #11): register /sw.js -> claim -> reload & fresh launch still behave identically
    await cdp.send('Page.navigate', { url: `${base}/` });
    await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    const swCtrl = await cdp.eval(`(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const deadline = Date.now() + 5000;
      while (!navigator.serviceWorker.controller && Date.now() < deadline) {
        await new Promise(r => setTimeout(r, 40));
      }
      const keys = await caches.keys();
      return { supported: true, controlled: Boolean(navigator.serviceWorker.controller), caches: keys };
    })()`);
    if (swCtrl.supported && swCtrl.controlled) {
      assert.ok(swCtrl.caches.includes('nexos-shell-v541'), 'Active Service Worker created nexos-shell-v541 cache');
      await cdp.eval(`switchView('notes')`);
      await cdp.send('Page.reload', { ignoreCache: false });
      await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
      assert.equal(await cdp.eval(`document.querySelector('.view.active')?.id`), 'view-notes', 'SW-controlled reload preserves Notes');
      assert.equal(await cdp.eval(`!window.__nexVrProbe.sawDashboardVisible`), true, 'SW-controlled reload had ZERO visible Home flash');
      await cdp.send('Page.navigate', { url: `${base}/` });
      await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
      assert.equal(await cdp.eval(`document.querySelector('.view.active')?.id`), 'view-dashboard', 'SW-controlled fresh launch opens Home');
    }

    // ─── REGRESSION MATRIX: startupBehavior="last", custom landingView & Android PWA Launch ───
    const docRecord = userDocs.get(uid);
    for (const scenario of [
      { label: 'startupBehavior=last', general: { landingView: 'notes', startupBehavior: 'last' }, classicLast: 'kanban', entLast: 'habits' },
      { label: 'custom landingView', general: { landingView: 'kanban', startupBehavior: 'landing' }, classicLast: 'notes', entLast: 'focus' },
    ]) {
      docRecord.data.adaptivePrefs = {
        v: 1,
        profileId: 'balanced',
        general: scenario.general,
        updatedAt: Date.now() + 10000,
      };
      // Classic: populate last_view + device adaptivePrefs -> Fresh launch opens Home, reload preserves active page
      await cdp.send('Page.navigate', { url: `${base}/` });
      await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
      await cdp.eval(`(() => {
        localStorage.setItem('nexos_classic_last_view_v1', ${JSON.stringify(scenario.classicLast)});
        localStorage.setItem('nexos_last_view_classic_v1', 'habits');
        const ap = getClassicAdaptivePrefs();
        NexAdaptive.writeDevicePrefs(classicAdaptiveIdentity(), { ...ap, general: ${JSON.stringify(scenario.general)}, updatedAt: Date.now() + 20000 });
      })()`);
      await cdp.send('Page.navigate', { url: `${base}/` });
      await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
      const clCheck = await cdp.eval(`({
        activeId: document.querySelector('.view.active')?.id,
        startup: getClassicAdaptivePrefs().general.startupBehavior,
        landing: getClassicAdaptivePrefs().general.landingView,
      })`);
      assert.equal(clCheck.startup, scenario.general.startupBehavior, `Classic keeps stored startupBehavior (${scenario.label})`);
      assert.equal(clCheck.landing, scenario.general.landingView, `Classic keeps stored landingView (${scenario.label})`);
      assert.equal(clCheck.activeId, 'view-dashboard', `Classic fresh launch opens Home even with ${scenario.label}`);

      await cdp.eval(`switchView('habits')`);
      await cdp.send('Page.reload', { ignoreCache: false });
      await cdp.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
      const clReloadCheck = await cdp.eval(`({
        activeId: document.querySelector('.view.active')?.id,
        zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
      })`);
      assert.equal(clReloadCheck.activeId, 'view-habits', `Classic reload preserves open Habits even with ${scenario.label}`);
      assert.equal(clReloadCheck.zeroHomeFlash, true, `Classic reload had ZERO Home flash under ${scenario.label}`);

      // Enterprise: populate last_view + device adaptivePrefs -> Fresh launch opens Home, reload preserves active page
      await cdp.send('Page.navigate', { url: `${base}/enterprise` });
      await cdp.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
      await cdp.eval(`(() => {
        localStorage.setItem('nexos_ent_last_view_v1', ${JSON.stringify(scenario.entLast)});
        localStorage.setItem('nexos_last_view_enterprise_v1', 'notes');
        const ap = getEnterpriseAdaptivePrefs();
        NexAdaptive.writeDevicePrefs(enterpriseAdaptiveIdentity(), { ...ap, general: ${JSON.stringify(scenario.general)}, updatedAt: Date.now() + 20000 });
      })()`);
      await cdp.send('Page.navigate', { url: `${base}/enterprise` });
      await cdp.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
      const entCheck = await cdp.eval(`({
        activeId: document.querySelector('.view-pane.active')?.id,
        startup: getEnterpriseAdaptivePrefs().general.startupBehavior,
        landing: getEnterpriseAdaptivePrefs().general.landingView,
      })`);
      assert.equal(entCheck.startup, scenario.general.startupBehavior, `Enterprise keeps stored startupBehavior (${scenario.label})`);
      assert.equal(entCheck.landing, scenario.general.landingView, `Enterprise keeps stored landingView (${scenario.label})`);
      assert.equal(entCheck.activeId, 'pane-dashboard', `Enterprise fresh launch opens Home even with ${scenario.label}`);

      await cdp.eval(`switchNexusView('focus')`);
      await cdp.send('Page.reload', { ignoreCache: false });
      await cdp.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
      const entReloadCheck = await cdp.eval(`({
        activeId: document.querySelector('.view-pane.active')?.id,
        zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
      })`);
      assert.equal(entReloadCheck.activeId, 'pane-focus', `Enterprise reload preserves open Focus even with ${scenario.label}`);
      assert.equal(entReloadCheck.zeroHomeFlash, true, `Enterprise reload had ZERO Home flash under ${scenario.label}`);
    }

    // Android PWA Launch Behavior (390x844 mobile WebAPK simulation, manifest start_url /?source=pwa + SW cache)
    const manifestJson = await fetch(`${base}/manifest.json?v=5.4.1`).then((r) => r.json());
    assert.equal(manifestJson.start_url, '/', 'PWA manifest start_url targets root Home');
    assert.equal(manifestJson.display, 'standalone', 'PWA manifest declares standalone display');

    const { targetId: pwaTab1 } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    cdp2 = await attachTarget(pwaTab1, true);
    await cdp2.send('Page.navigate', { url: `${base}/?source=pwa` });
    await cdp2.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    const pwaClassicLaunch = await cdp2.eval(`(async () => {
      let controlled = Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
      if ('serviceWorker' in navigator && !controlled) {
        await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        controlled = Boolean(navigator.serviceWorker.controller);
      }
      return {
        activeId: document.querySelector('.view.active')?.id,
        innerWidth: window.innerWidth,
        ua: navigator.userAgent,
        controlled,
      };
    })()`);
    assert.equal(pwaClassicLaunch.activeId, 'view-dashboard', 'Android PWA cold launch opens Classic Home even with startupBehavior=last & custom landingView');
    assert.ok(pwaClassicLaunch.ua.includes('Android') && pwaClassicLaunch.innerWidth <= 400, 'Android PWA mobile emulation active');
    // Pull-to-refresh / in-session reload inside Android PWA preserves active module with zero Home flash
    await cdp2.eval(`switchView('notes')`);
    await cdp2.send('Page.reload', { ignoreCache: false });
    await cdp2.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    const pwaClassicReload = await cdp2.eval(`({
      activeId: document.querySelector('.view.active')?.id,
      zeroHomeFlash: !window.__nexVrProbe.sawDashboardVisible,
    })`);
    assert.equal(pwaClassicReload.activeId, 'view-notes', 'Android PWA pull-to-refresh/reload preserves active Notes view');
    assert.equal(pwaClassicReload.zeroHomeFlash, true, 'Android PWA reload had ZERO Home flash');
    assert.deepEqual(cdp2.errs, [], 'Zero uncaught runtime errors during Android PWA Classic test');
    assert.deepEqual(cdp2.badNet, [], 'Zero >=400 network errors during Android PWA Classic test');
    await cdp.send('Target.closeTarget', { targetId: pwaTab1 });
    cdp2.close(); cdp2 = null;

    // Closing Android PWA and relaunching from launcher icon (/?source=pwa) opens Home cleanly
    const { targetId: pwaTab2 } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    cdp2 = await attachTarget(pwaTab2, true);
    await cdp2.send('Page.navigate', { url: `${base}/?source=pwa` });
    await cdp2.waitFor('document.readyState === "complete" && typeof switchView === "function" && stateLoadedOk');
    assert.equal(await cdp2.eval(`document.querySelector('.view.active')?.id`), 'view-dashboard', 'Android PWA cold relaunch after closing opens Classic Home');
    // Switch Android PWA to Enterprise, navigate to Habits, reload (no flash), close & relaunch -> Home
    await cdp2.send('Page.navigate', { url: `${base}/enterprise?source=pwa` });
    await cdp2.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
    assert.equal(await cdp2.eval(`document.querySelector('.view-pane.active')?.id`), 'pane-dashboard', 'Android PWA Enterprise cold launch opens Home');
    await cdp2.eval(`switchNexusView('habits')`);
    await cdp2.send('Page.reload', { ignoreCache: false });
    await cdp2.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
    assert.equal(await cdp2.eval(`document.querySelector('.view-pane.active')?.id`), 'pane-habits', 'Android PWA Enterprise reload preserves Habits');
    assert.equal(await cdp2.eval(`!window.__nexVrProbe.sawDashboardVisible`), true, 'Android PWA Enterprise reload had ZERO Home flash');
    assert.deepEqual(cdp2.errs, [], 'Zero uncaught runtime errors during Android PWA Enterprise reload test');
    assert.deepEqual(cdp2.badNet, [], 'Zero >=400 network errors during Android PWA Enterprise reload test');
    await cdp.send('Target.closeTarget', { targetId: pwaTab2 });
    cdp2.close(); cdp2 = null;

    const { targetId: pwaTab3 } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    cdp2 = await attachTarget(pwaTab3, true);
    await cdp2.send('Page.navigate', { url: `${base}/enterprise?source=pwa` });
    await cdp2.waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && enterpriseSession.ready');
    assert.equal(await cdp2.eval(`document.querySelector('.view-pane.active')?.id`), 'pane-dashboard', 'Android PWA Enterprise closed-app relaunch opens Home');
    assert.deepEqual(cdp2.errs, [], 'Zero uncaught runtime errors during Android PWA Enterprise relaunch test');
    assert.deepEqual(cdp2.badNet, [], 'Zero >=400 network errors during Android PWA Enterprise relaunch test');
    await cdp.send('Target.closeTarget', { targetId: pwaTab3 });
    cdp2.close(); cdp2 = null;

    assert.deepEqual(cdp.errs, [], 'Zero uncaught runtime errors during launch-vs-reload browser suite: ' + JSON.stringify(cdp.errs));
    assert.deepEqual(cdp.badNet, [], 'Zero >=400 network errors during launch-vs-reload browser suite');
    console.log('Chrome headless launch-vs-refresh no-flash acceptance checks passed (Classic + Enterprise).');
  } finally {
    if (cdp2) cdp2.close();
    if (cdp) cdp.close();
    try { proc.kill(); } catch (_) {}
    User.findById = orig.uf; UserState.findOne = orig.sf; UserState.create = orig.sc; UserState.findOneAndUpdate = orig.su;
    Chat.find = orig.cf; PushPreference.findOne = orig.pf;
    if (StudyDocument && orig.sdf) StudyDocument.find = orig.sdf;
    if (srv.listening) await new Promise((r) => srv.close(r));
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (_) {}
  }
}

runBrowserSuite().then(() => {
  console.log('NexOS 5.1.1 launch-vs-refresh & no-home-flash regression tests passed.');
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
