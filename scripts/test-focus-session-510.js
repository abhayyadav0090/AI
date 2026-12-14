'use strict';
const assert = require('node:assert/strict');
process.env.TZ = 'Asia/Kolkata';
require('../lib/frontend/focus-session.js');
const Focus = globalThis.NexFocusSession;
assert.ok(Focus, 'shared focus session helpers load');

// 14 minutes paused, serialized/reloaded, then resumed for one more minute.
const start = new Date(2026, 10, 29, 23, 30, 0).getTime();
const pausedAt = start + 14 * 60 * 1000;
let session = {
  id: 'focus_test_14', mode: 'focus', durationSeconds: 15 * 60,
  segments: [{ startAt: start, endAt: pausedAt }], activeSince: 0,
  running: false, completed: false, taskId: 'task-1'
};
assert.equal(Focus.elapsedMs(session, pausedAt), 14 * 60 * 1000, 'paused 14 minutes are preserved');
let rows = Focus.dailyEntries(session, pausedAt);
assert.equal(rows.length, 1);
assert.equal(rows[0].minutes, 14, '14 paused minutes appear in the daily log');
assert.equal(rows[0].sessionId, 'focus_test_14');
assert.equal(Focus.completedSessionCount(rows), 0, 'paused partial work updates minutes but is not counted as a completed session');

session = JSON.parse(JSON.stringify(session)); // browser refresh round-trip
session.running = true;
session.activeSince = pausedAt + 5000;
const resumedAt = session.activeSince + 60 * 1000;
assert.equal(Focus.elapsedMs(session, resumedAt), 15 * 60 * 1000, 'resume continues the same 14-minute session');
rows = Focus.dailyEntries(session, resumedAt);
assert.equal(rows[0].minutes, 15, 'resumed session updates the same daily record to 15 minutes');
session.segments.push({ startAt: session.activeSince, endAt: resumedAt });
session.activeSince = 0; session.running = false; session.completed = true;
const completedRows = Focus.dailyEntries(session, resumedAt);
assert.equal(completedRows[0].minutes, 15, 'completed record contains 15 minutes exactly');
assert.equal(completedRows[0].completed, true);
assert.equal(Focus.completedSessionCount(completedRows), 1, 'completed session is counted once');

// Idempotent upsert and conflict merge: no duplicate session rows or time regression.
const upserted = Focus.upsertEntries(rows, completedRows);
assert.equal(upserted.length, 1, 'session upsert replaces the prior partial row');
const merged = Focus.mergeLogs(
  [{ date: rows[0].date, minutes: 14, sessionId: 'focus_test_14', updatedAt: 200 }],
  [{ date: rows[0].date, minutes: 13, sessionId: 'focus_test_14', updatedAt: 300 }],
  []
);
assert.equal(merged.length, 1, 'session merge does not duplicate the row');
assert.equal(merged[0].minutes, 14, 'a newer stale snapshot cannot reduce recorded focus time');
const mergedComplete = Focus.mergeLogs(merged, completedRows, []);
assert.equal(mergedComplete.length, 1);
assert.equal(mergedComplete[0].minutes, 15);
assert.equal(mergedComplete[0].completed, true);

// Midnight split: 23:50 to 00:20 local time is 10 minutes + 20 minutes.
const nightStart = new Date(2026, 10, 29, 23, 50, 0).getTime();
const nightEnd = new Date(2026, 10, 30, 0, 20, 0).getTime();
const split = Focus.splitIntervalByLocalDay(nightStart, nightEnd);
const keys = [...split.keys()];
assert.deepEqual(keys, ['2026-11-29', '2026-11-30']);
assert.equal(Math.round(split.get('2026-11-29') / 60000), 10);
assert.equal(Math.round(split.get('2026-11-30') / 60000), 20);
const nightSession = { id: 'focus_midnight', segments: [{ startAt: nightStart, endAt: nightEnd }], running: false, completed: true };
const nightRows = Focus.dailyEntries(nightSession, nightEnd);
assert.deepEqual(nightRows.map(x => [x.date, x.minutes]), [['2026-11-29', 10], ['2026-11-30', 20]]);
assert.equal(nightRows.reduce((sum, x) => sum + x.minutes, 0), 30);

// Sidebar and quick-action requirements are enforced by source-level assertions.
const fs = require('node:fs');
const classicHtml = fs.readFileSync(require('node:path').join(__dirname, '../public/index.html'), 'utf8');
const classicJs = fs.readFileSync(require('node:path').join(__dirname, '../public/app.js'), 'utf8');
const enterpriseHtml = fs.readFileSync(require('node:path').join(__dirname, '../public/enterprise.html'), 'utf8') + '\n' + fs.readFileSync(require('node:path').join(__dirname, '../public/enterprise.js'), 'utf8');
assert.equal(classicHtml.includes('id="classic-nav-pinned"'), false, 'Classic pinned sidebar host removed');
assert.equal(enterpriseHtml.includes('id="ent-nav-pinned"'), false, 'Enterprise pinned sidebar host removed');
assert.equal(classicHtml.includes('id="nexos-study-btn"'), false, 'Classic Home Study Studio duplicate shortcut removed');
assert.equal(enterpriseHtml.includes('onclick="openStudyStudio()">📚 Study Studio</button>'), false, 'Enterprise Home Study Studio duplicate shortcut removed');
assert.equal(classicHtml.includes('id="nav-study"'), true, 'Classic dedicated Study Studio sidebar entry remains');
assert.equal(enterpriseHtml.includes('id="nav-study"'), true, 'Enterprise dedicated Study Studio sidebar entry remains');
const onboarding = fs.readFileSync(require('node:path').join(__dirname, '../lib/frontend/onboarding.js'), 'utf8');
assert.equal(onboarding.includes("title: 'Pin Favorite Destinations'"), false, 'obsolete sidebar pin onboarding hint removed');
assert.equal(classicJs.includes("grpWs.textContent = `Workspace"), false, 'Classic category headings are not rendered');
assert.equal(classicJs.includes('Focus & Growth ${grCollapsed'), false, 'Classic Focus & Growth heading is not rendered');
assert.equal(enterpriseHtml.includes('<span>Workspace</span><span class="nav-group-caret"'), false, 'Enterprise Workspace category heading removed');
assert.equal(enterpriseHtml.includes('<span>Productivity</span><span class="nav-group-caret"'), false, 'Enterprise Focus & Growth category heading removed');
assert.equal(classicJs.includes("NexAdaptive.togglePin(getClassicAdaptivePrefs()"), false, 'Classic sidebar pin controls removed');
assert.equal(enterpriseHtml.includes("NexAdaptive.togglePin(getEnterpriseAdaptivePrefs()"), false, 'Enterprise sidebar pin controls removed');

const sw = fs.readFileSync(require('node:path').join(__dirname, '../public/sw.js'), 'utf8');
assert.equal(classicHtml.includes('focus-session.js?v=5.4.1'), true, 'Classic loads the shared Focus session helper');
assert.equal(enterpriseHtml.includes('focus-session.js?v=5.4.1'), true, 'Enterprise loads the shared Focus session helper');
assert.equal(sw.includes("'/lib/frontend/focus-session.js?v=5.4.1'"), true, 'Service Worker precaches the shared Focus session helper');
assert.equal(classicJs.includes('focusSession: pomFocusSession ? JSON.parse(JSON.stringify(pomFocusSession)) : null'), true, 'Classic persists the active Focus session with its timer');
assert.equal(enterpriseHtml.includes('focusSession: enterpriseFocusSession ? JSON.parse(JSON.stringify(enterpriseFocusSession)) : null'), true, 'Enterprise persists the active Focus session with its timer');
assert.equal(classicJs.includes('pauseClassicFocusSegment(Date.now(), true)'), true, 'Classic pause immediately flushes Focus time');
assert.equal(enterpriseHtml.includes('pauseEnterpriseFocusSegment(at, true)'), true, 'Enterprise pause immediately flushes Focus time');
assert.equal(classicJs.includes('finishClassicFocusSession(finishedEndAt || Date.now(), true)'), true, 'Classic completion updates the existing session record');
assert.equal(enterpriseHtml.includes('finishEnterpriseFocusSession(finishedEndAt, true)'), true, 'Enterprise completion updates the existing session record');
assert.equal(classicJs.includes('focusLogSession(mins)'), false, 'Classic no longer appends a second fixed-duration session log');
assert.equal(enterpriseHtml.includes('focusLogSession(mins)'), false, 'Enterprise no longer appends a second fixed-duration session log');
assert.equal(classicHtml.includes('Action Mode'), true, 'Classic existing Action Mode shortcut is preserved');
assert.equal(enterpriseHtml.includes('Action Mode'), true, 'Enterprise existing Action Mode shortcut is preserved');

console.log('NexOS 5.1.0 Focus session persistence, midnight accounting, merge, and navigation tests passed.');
