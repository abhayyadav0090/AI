'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
require('../lib/frontend/focus-session.js');
const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'enterprise.js'), 'utf8');
const start = html.indexOf('function safeEnterpriseStage(value)');
const end = html.indexOf('function enterpriseLocalKey()', start);
if (start < 0 || end < 0) throw new Error('Enterprise data-mapping adapter not found.');
const adapters = html.slice(start, end);
const context = {
  NexFocusSession: globalThis.NexFocusSession,
  state: { tasks: [], habits: [], notes: [], pomodoroLog: [], pomodoroStats: {}, currentNoteId: null },
  uid: (() => { let id = 0; return () => `test-${++id}`; })(),
  console,
};
vm.createContext(context);
new vm.Script(adapters, { filename: 'enterprise-data-adapters.js' }).runInContext(context);
const classic = {
  tasks: [{ id: 'shared-task', title: 'Keep this task', desc: 'classic fields', col: 'inprogress', priority: 'high', due: '2026-10-25', created: 123, tags: ['shared'], subtasks: [{ id: 'st1', text: 'Subtask', completed: true }] }],
  habits: [{ id: 'shared-habit', name: 'Read', color: '#3A0F34', streak: 4, checks: { '2026-10-23': true } }],
  notes: [{ id: 'shared-note', title: 'Keep note', content: 'Content', tags: ['tag'], pinned: true, created: 456 }],
  pomodoroLog: [{ date: '2026-10-23', minutes: 25 }],
  pomodoroStats: { totalToday: 25, sessionsToday: 1, longestStreak: 1, lastDate: '2026-10-23' },
  currentNoteId: 'shared-note', theme: 'dark', seeded: true, dailyPlan: { date: '2026-10-23', items: [] },
  enterpriseWorkspace: { theme: 'apple-light', density: 'compact', pomodoroStats: { totalMins: 175, sessions: 7, streak: 4 } }
};
let enterprise = context.classicRootToEnterprise(classic, {});
if (enterprise.tasks[0].stage !== 'inprogress' || enterprise.tasks[0].priority !== 'high') throw new Error('Classic task did not map to Enterprise status/priority.');
if (enterprise.habits[0].checks['2026-10-23'] !== true || enterprise.notes[0].content !== 'Content') throw new Error('Habits/notes did not load from the shared backend state.');
if (enterprise.pomodoroStats.totalMins !== 175 || enterprise.theme !== 'apple-light') throw new Error('Enterprise UI preferences/focus stats were not loaded.');
enterprise.tasks[0].stage = 'review';
enterprise.tasks[0].desc = 'updated from enterprise';
enterprise.tasks.push({ id: 'new-enterprise-task', title: 'Created in Enterprise', stage: 'todo', priority: 'medium', due: '2026-10-26', created: 789, tags: [], subtasks: [] });
enterprise.notes[0].content = 'Edited in Enterprise';
context.state = enterprise;
const merged = context.enterpriseToClassicRoot(classic);
if (merged.tasks[0].col !== 'review' || merged.tasks[0].desc !== 'updated from enterprise') throw new Error('Enterprise edits did not map back to Classic canonical task fields.');
if ('stage' in merged.tasks[0] || 'dueDate' in merged.tasks[0]) throw new Error('Enterprise-only fields leaked into Classic canonical tasks.');
if (!merged.tasks.some(t => t.id === 'new-enterprise-task')) throw new Error('New Enterprise task missing from shared root state.');
if (merged.notes[0].content !== 'Edited in Enterprise') throw new Error('Enterprise note edits did not map back to shared state.');
if (merged.theme !== 'dark') throw new Error('Enterprise theme unexpectedly overwrote Classic theme.');
if (merged.dailyPlan.date !== classic.dailyPlan.date) throw new Error('Classic-only workspace fields were not preserved.');
if (merged.enterpriseWorkspace.theme !== 'apple-light' || merged.enterpriseWorkspace.density !== 'compact') throw new Error('Enterprise-specific display preferences were not saved.');
console.log('Enterprise-to-Classic workspace mapping checks passed.');

// ---- 2.4.0: merging, so a save never wipes changes made elsewhere ----
const assert = require('node:assert');
const T = (id, extra = {}) => ({ id, title: id, col: 'todo', ...extra });
const J = v => JSON.parse(JSON.stringify(v)); // values from the sandboxed script have another Array prototype
// 1. A task added on another device survives
let out = context.mergeById([T('a'), T('remote-new')], [T('a')], [T('a')]);
assert.deepStrictEqual(J(out.map(t => t.id)), ['a', 'remote-new'], 'task added elsewhere was dropped');
// 2. A task I added is kept
out = context.mergeById([T('a')], [T('a'), T('mine')], [T('a')]);
assert.deepStrictEqual(J(out.map(t => t.id)).sort(), ['a', 'mine'], 'task added here was dropped');
// 3. A task I deleted stays deleted; one deleted elsewhere stays deleted
out = context.mergeById([T('a'), T('b')], [T('a')], [T('a'), T('b')]);
assert.deepStrictEqual(J(out.map(t => t.id)), ['a'], 'task deleted here came back');
out = context.mergeById([T('a')], [T('a'), T('b')], [T('a'), T('b')]);
assert.deepStrictEqual(J(out.map(t => t.id)), ['a'], 'task deleted elsewhere came back');
// 4. Untouched here + edited elsewhere: take the other edit
out = context.mergeById([T('a', { title: 'edited on phone' })], [T('a')], [T('a')]);
assert.strictEqual(out[0].title, 'edited on phone', 'edit from another device was overwritten');
// 5. Edited here + edited elsewhere: my fields win, their other fields survive
out = context.mergeById([T('a', { title: 'phone', desc: 'phone desc' })], [T('a', { title: 'laptop' })], [T('a')]);
assert.strictEqual(out[0].title, 'laptop'); assert.strictEqual(out[0].desc, 'phone desc');
// 6. Edited here but deleted elsewhere: keep my edit
out = context.mergeById([], [T('a', { title: 'kept edit' })], [T('a')]);
assert.strictEqual(out.length, 1, 'edit made here was lost to a delete elsewhere');
// 7. Focus log: sessions from both sides are kept, nothing doubles
out = context.mergeLogs([{ date: '2026-10-24', minutes: 25 }, { date: '2026-10-24', minutes: 50 }], [{ date: '2026-10-24', minutes: 25 }, { date: '2026-10-24', minutes: 15 }], [{ date: '2026-10-24', minutes: 25 }]);
assert.strictEqual(out.length, 3, 'focus log merge doubled or dropped entries');
assert.ok(out.some(l => l.minutes === 15) && out.some(l => l.minutes === 50));
// 8. Dates follow the local calendar, not UTC
const lateEvening = new Date(2026, 9, 24, 0, 30); // 00:30 local on 24 Oct
assert.strictEqual(context.localDateKey(lateEvening), '2026-10-24', 'local date key is not the local calendar day');
console.log('Enterprise bridge + merge tests passed.');

// ---- 2.5.0: themes saved under the old Fluent names open as the Apple ones ----
const legacy = context.classicRootToEnterprise({ enterpriseWorkspace: { theme: 'fluent-light', themeVersion: 2 } }, {});
assert.strictEqual(legacy.theme, 'apple-light', 'old Fluent light theme was not renamed');
const legacyDark = context.classicRootToEnterprise({ enterpriseWorkspace: { theme: 'fluent-dark', themeVersion: 2 } }, {});
assert.strictEqual(legacyDark.theme, 'apple-dark', 'old Fluent dark theme was not renamed');
const untouched = context.classicRootToEnterprise({ enterpriseWorkspace: { theme: 'fluent-dark' } }, {});
assert.strictEqual(untouched.theme, 'cyber-aubergine', 'old default theme should move to Ember once');
const cobalt = context.classicRootToEnterprise({ enterpriseWorkspace: { theme: 'cobalt-lime-dark', themeVersion: 2 } }, {});
assert.strictEqual(cobalt.theme, 'cobalt-lime-dark', 'Cobalt Lime theme was not kept after reload');
const bogus = context.classicRootToEnterprise({ enterpriseWorkspace: { theme: 'not-a-theme', themeVersion: 2 } }, {});
assert.strictEqual(bogus.theme, 'cyber-aubergine', 'unknown theme should fall back to Ember');
const themeHtml = ['enterprise.html', 'enterprise.css', 'enterprise.js'].map(f => require('fs').readFileSync(require('path').join(__dirname, '..', 'public', f), 'utf8')).join('\n');
assert.ok(themeHtml.includes('data-theme-key="cobalt-lime-dark"'), 'Cobalt Lime missing from the theme cards');
assert.ok(themeHtml.includes('[data-theme="cobalt-lime-dark"] {'), 'Cobalt Lime colours are missing');
assert.strictEqual((themeHtml.match(/'cyber-aubergine', 'cobalt-lime-dark'/g) || []).length, 2, 'Cobalt Lime must be in both saved-theme allowlists');
// 3.4.6: Violet Orchid theme and matching theme icons
const orchid = context.classicRootToEnterprise({ enterpriseWorkspace: { theme: 'violet-orchid-dark', themeVersion: 2 } }, {});
assert.strictEqual(orchid.theme, 'violet-orchid-dark', 'Violet Orchid theme was not kept after reload');
assert.ok(themeHtml.includes('data-theme-key="violet-orchid-dark"') && themeHtml.includes('[data-theme="violet-orchid-dark"] {'), 'Violet Orchid missing from cards or colours');
assert.strictEqual((themeHtml.match(/'cobalt-lime-dark', 'violet-orchid-dark'/g) || []).length, 2, 'Violet Orchid must be in both saved-theme allowlists');
// 3.4.7: preview cards, Ember rename, Midnight/Tonal retired
assert.ok(!themeHtml.includes('<select class="theme-dropdown"'), 'theme dropdown should be replaced by preview cards');
['apple-dark', 'apple-light', 'cyber-aubergine', 'cobalt-lime-dark', 'violet-orchid-dark'].forEach(k => assert.ok(themeHtml.includes('data-theme-key="' + k + '"'), 'missing theme card ' + k));
assert.strictEqual((themeHtml.match(/class="theme-card"/g) || []).length, 5, 'exactly five theme cards expected');
assert.ok(themeHtml.includes('--theme-name: "Ember"') && !themeHtml.includes('Overgame') && !themeHtml.includes('Midnight') && !themeHtml.includes('Tonal"'), 'Ember rename / retired theme names');
assert.ok(!themeHtml.includes('[data-theme="material-dark"]') && !themeHtml.includes('[data-theme="material-light"]'), 'retired theme colours should be removed');
assert.strictEqual(context.classicRootToEnterprise({ enterpriseWorkspace: { theme: 'material-dark', themeVersion: 2 } }, {}).theme, 'apple-dark', 'old Midnight should open as Glass');
assert.strictEqual(context.classicRootToEnterprise({ enterpriseWorkspace: { theme: 'material-light', themeVersion: 2 } }, {}).theme, 'apple-light', 'old Tonal should open as Daylight');
console.log('Theme renaming checks passed.');

// ---- 2.5.3: Recently deleted keeps 30 days, 30 entries, and drops bad data ----
const nowMs = Date.now(), J2 = v => JSON.parse(JSON.stringify(v));
const kept = J2(context.pruneTrash([
  null, 7, { id: 'x', kind: 'bomb', item: {}, deletedAt: nowMs },
  { id: 'old', kind: 'task', item: { id: 't' }, deletedAt: nowMs - 31 * 864e5 },
  { id: 'ok', kind: 'habit', item: { id: 'h', name: 'H' }, deletedAt: nowMs - 1000 },
  { id: 'ok', kind: 'habit', item: { id: 'h2', name: 'H2' }, deletedAt: nowMs },
  { id: 'big', kind: 'note', item: { id: 'n', content: 'x'.repeat(70000) }, deletedAt: nowMs },
]));
assert.strictEqual(kept.length, 1, 'only the one valid, recent, unique entry should stay');
assert.strictEqual(kept[0].id, 'ok');
assert.strictEqual(J2(context.pruneTrash(Array.from({ length: 50 }, (_, i) => ({ id: 'e' + i, kind: 'note', item: { id: 'n' + i }, deletedAt: nowMs - i })))).length, 30, 'at most 30 entries are kept');
console.log('Recently deleted rules passed.');

// ---- Quick-start goal: sets the focus timer once, then the user's own timer wins; profile survives a save ----
{
  const J3 = v => JSON.parse(JSON.stringify(v));
  const study = J3(context.classicRootToEnterprise({ profile: { goal: 'study', at: 1 } }, {}));
  assert.strictEqual(study.pomoTotalTime, 50 * 60, 'study goal should default the focus timer to 50 minutes');
  assert.strictEqual(study.pomoGoalApplied, 'study');
  const later = J3(context.classicRootToEnterprise({ profile: { goal: 'study', at: 1 } }, { pomoGoalApplied: 'study', pomoTotalTime: 30 * 60, pomoTimeRemaining: 30 * 60 }));
  assert.strictEqual(later.pomoTotalTime, 30 * 60, 'a timer the user changed after the goal was applied must be kept');
  const none = J3(context.classicRootToEnterprise({}, {}));
  assert.strictEqual(none.pomoTotalTime, 25 * 60, 'no goal keeps the 25-minute default');
  const odd = J3(context.classicRootToEnterprise({ profile: { goal: '__proto__' } }, {}));
  assert.strictEqual(odd.pomoTotalTime, 25 * 60, 'an unknown goal is ignored');
  context.state = context.classicRootToEnterprise({ profile: { goal: 'habits', at: 1 }, seeded: true }, {});
  const saved = context.enterpriseToClassicRoot({ profile: { goal: 'habits', at: 1 }, seeded: true });
  assert.strictEqual(saved.profile.goal, 'habits', 'profile must survive an Enterprise save');
  assert.strictEqual(saved.seeded, true);
  assert.strictEqual(saved.enterpriseWorkspace.pomoGoalApplied, 'habits');
  console.log('Quick-start goal rules (Enterprise) passed.');
}

// ---- 3.0.1: pending offline state must preserve local edits/deletes and remote additions ----
{
  const start = html.indexOf('function mergePendingLocalRoot(remoteRoot, localRoot)');
  const end = html.indexOf('async function loadWorkspaceState()', start);
  if (start < 0 || end < 0) throw new Error('Pending-cache reconciliation helper not found.');
  new vm.Script(html.slice(start, end), { filename: 'pending-cache-merge.js' }).runInContext(context);
  const now = Date.now();
  const remote = {
    tasks: [T('edited', { title: 'server title' }), T('deleted-remotely-locally', { title: 'should be trashed' }), T('remote-only')],
    habits: [{ id: 'habit-remote', name: 'Remote habit' }],
    notes: [{ id: 'note-remote', title: 'Remote note' }],
    pomodoroLog: [
      { date: '2026-11-06', minutes: 25, taskId: 'same' },
      { date: '2026-11-06', minutes: 25, taskId: 'same' }
    ],
    trash: []
  };
  const local = {
    tasks: [T('edited', { title: 'local pending edit' }), T('local-new')],
    habits: [], notes: [],
    pomodoroLog: [
      { date: '2026-11-06', minutes: 25, taskId: 'same' },
      { date: '2026-11-06', minutes: 25, taskId: 'same' },
      { date: '2026-11-06', minutes: 25, taskId: 'same' },
      { date: '2026-11-06', minutes: 15, taskId: 'local-focus' }
    ],
    trash: [{ id: 'trash-c', kind: 'task', item: { id: 'deleted-remotely-locally' }, deletedAt: now }]
  };
  const reconciled = context.mergePendingLocalRoot(remote, local);
  const ids = reconciled.tasks.map(t => t.id).sort();
  assert.deepStrictEqual(J(ids), ['edited', 'local-new', 'remote-only'].sort(), 'pending cache merge should retain local edits/additions and remote-only records, while preserving local deletions');
  assert.strictEqual(reconciled.tasks.find(t => t.id === 'edited').title, 'local pending edit');
  assert.strictEqual(reconciled.pomodoroLog.length, 4, 'offline focus log merge must preserve repeated sessions without double-counting synced sessions');
  assert.ok(reconciled.pomodoroLog.some(l => l.taskId === 'local-focus'));
  console.log('Pending offline cache reconciliation checks passed.');
}
