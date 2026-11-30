const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const classicHtml = read('public/index.html');
const enterpriseHtml = read('public/index-redesign.html');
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

function runBoot(script, key, savedView, shell) {
  const root = makeElement('html');
  root.style = { setProperty() {} };
  const styleNodes = [];
  const listeners = {};
  const ids = {};
  const viewNames = shell === 'classic'
    ? ['dashboard', 'kanban', 'pomodoro', 'habits', 'notes', 'analytics', 'ai', 'study']
    : ['dashboard', 'kanban', 'calendar', 'focus', 'habits', 'notes', 'analytics', 'ai', 'study'];
  viewNames.forEach((name) => {
    ids[(shell === 'classic' ? 'view-' : 'pane-') + name] = makeElement(name, name === 'dashboard' ? ['active'] : []);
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
  const mobile = ['dashboard','kanban','focus','notes','more','study'].map((name) => {
    const el = makeElement(name);
    el.dataset.view = name;
    return el;
  });
  const doc = {
    documentElement: root,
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
  const storage = { getItem: (k) => k === key ? savedView : null };
  const window = { matchMedia: () => ({ matches: true }) };
  const context = { document: doc, window, localStorage: storage, matchMedia: () => ({ matches: true }), Math, JSON, Object, String };
  vm.runInNewContext(script, context);
  return { doc, root, styleNodes, listeners, ids, nav, mobile };
}

const classicScript = extractScript(classicHtml, 'classicViewLabels');
const classic = runBoot(classicScript, 'nexos_last_view_classic_v1', 'habits', 'classic');
assert.strictEqual(classic.root.attrs['data-nexos-boot-view'], 'habits', 'Classic sets its boot view before body paint');
assert.match(classic.styleNodes[0].textContent, /#view-dashboard\.active\{display:none!important\}/, 'Classic hides default Dashboard during startup');
assert.match(classic.styleNodes[0].textContent, /#view-habits\{display:block!important/, 'Classic reveals the saved view before app hydration');
classic.listeners.DOMContentLoaded[0]();
assert.ok(classic.ids['view-habits'].classList.contains('active'), 'Classic activates the saved page before async startup');
assert.ok(!classic.ids['view-dashboard'].classList.contains('active'), 'Classic removes Dashboard as active page');
assert.strictEqual(classic.root.attrs['data-nexos-boot-view'], undefined, 'Classic releases boot CSS handoff after activation');

const enterpriseScript = extractScript(enterpriseHtml, "labels = { dashboard: 'Dashboard'");
const enterprise = runBoot(enterpriseScript, 'nexos_last_view_enterprise_v1', 'habits', 'enterprise');
assert.strictEqual(enterprise.root.attrs['data-nexos-boot-view'], 'habits', 'Enterprise sets its boot view before body paint');
assert.match(enterprise.styleNodes[0].textContent, /#pane-dashboard\.active\{display:none!important\}/, 'Enterprise hides default Dashboard during startup');
assert.match(enterprise.styleNodes[0].textContent, /#pane-habits\{display:block!important/, 'Enterprise reveals the saved view before hydration');
enterprise.listeners.DOMContentLoaded[0]();
assert.ok(enterprise.ids['pane-habits'].classList.contains('active'), 'Enterprise activates the saved page before async startup');
assert.ok(!enterprise.ids['pane-dashboard'].classList.contains('active'), 'Enterprise removes Dashboard as active page');
assert.strictEqual(enterprise.doc.title, 'Habit Mastery · NexOS Enterprise', 'Enterprise title reflects the restored view');

const classicStudy = runBoot(classicScript, 'nexos_last_view_classic_v1', 'study', 'classic');
assert.match(classicStudy.styleNodes[0].textContent, /Restoring Study Studio/, 'Classic Study Studio gets a visible handoff placeholder');
assert.ok(classicStudy.ids['view-dashboard'].classList.contains('active'), 'Study handoff leaves previous view metadata intact until Study opens');
assert.strictEqual(classicStudy.root.attrs['data-nexos-boot-view'], 'study', 'Classic retains Study boot mask until the Study module mounts');

assert.match(classicApp, /restoreClassicLastView\(\)/, 'Existing authenticated Classic restore remains as the hydration fallback');
assert.match(enterpriseHtml, /restoreEnterpriseLastView\(\)/, 'Existing authenticated Enterprise restore remains as the hydration fallback');

console.log('NexOS 5.1.1 no-home-flash regression tests passed.');
