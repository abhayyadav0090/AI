'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
require('../public/focus-session.js');
const Focus = globalThis.NexFocusSession;
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const enterprise = fs.readFileSync(path.join(__dirname, '../public/index-redesign.html'), 'utf8');
const classicBlock = app.slice(app.indexOf('function classicFocusSessionElapsed('), app.indexOf('\nfunction setMode(', app.indexOf('function classicFocusSessionElapsed(')));
const enterpriseBlock = enterprise.slice(enterprise.indexOf('function enterpriseFocusElapsed('), enterprise.indexOf('\nfunction setPomodoroMode(', enterprise.indexOf('function enterpriseFocusElapsed(')));
assert.ok(classicBlock.includes('function restoreClassicPomodoro()'));
assert.ok(enterpriseBlock.includes('function restoreEnterprisePomodoroSession()'));

function fakeDate(now) {
  return class FakeDate extends Date { static now() { return now; } };
}
function storage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return { getItem: key => values.has(key) ? values.get(key) : null, setItem: (key, value) => values.set(key, String(value)), values };
}
function classicContext(now, localStorage) {
  const ctx = {
    Date: fakeDate(now), NexFocusSession: Focus, window: { NexFocusSession: Focus },
    CLASSIC_POMO_KEY: 'classic-pomo', pomTimer: null, pomState: { mode: 'focus', remaining: 900, running: false, sessionCount: 0, endAt: 0 },
    pomFocusSession: null, lastFocusLogFlushAt: 0, pomDurations: { focus: 15, short: 5, long: 15 },
    focusTaskId: '', focusPromptId: '', state: { profile: {}, tasks: [], pomodoroLog: [], pomodoroStats: { sessionsToday: 0, totalToday: 0, lastDate: '' } },
    localStorage, uid: () => 'classic-lifecycle', today: () => Focus.localDateKey(now),
    saveState() {}, renderPomoStats() {}, updateStats() {}, renderDashboard() {}, renderKanban() {}, updateContextPanel() {}, renderAnalytics() {}, renderPomTimer() {}, renderFocusTask() {},
    document: { querySelectorAll: () => [], getElementById: () => null }, clearInterval() {}, setInterval: () => 1,
    pomTick() {}, updateDurations() {}, pomSessionComplete() {}
  };
  vm.createContext(ctx);
  new vm.Script(classicBlock).runInContext(ctx);
  return ctx;
}
function enterpriseContext(now, localStorage) {
  const ctx = {
    Date: fakeDate(now), NexFocusSession: Focus, window: { NexFocusSession: Focus },
    ENT_POMO_PERSIST_KEY: 'enterprise-pomo', pomoEndAt: 0, pomoTimerInterval: null,
    enterpriseFocusSession: null, lastEnterpriseFocusLogFlushAt: 0,
    focusTaskId: '', focusPromptId: '', uid: () => 'enterprise-lifecycle', today: () => Focus.localDateKey(now),
    state: { pomoMode: 'focus', pomoTimeRemaining: 900, pomoTotalTime: 900, pomoRunning: false, pomoGoalApplied: true, tasks: [], pomodoroLog: [], pomodoroStats: { totalMins: 100, sessions: 5, streak: 2, lastDate: '2026-11-28' } },
    localStorage, readJSONStorage: key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return null; } },
    getEnterprisePomoDurations: () => ({ focus: 15, short: 5, long: 15 }),
    saveWorkspaceState() {}, renderDashboard() {}, renderKanban() {}, updateKPICounters() {}, renderPomTimerUI() {}, renderFocusTask() {}, renderAnalyticsCharts() {}, updatePomoTitle() {}, pomoTick() {},
    document: { querySelectorAll: () => [], getElementById: () => null }, clearInterval() {}, setInterval: () => 1
  };
  vm.createContext(ctx);
  new vm.Script(enterpriseBlock).runInContext(ctx);
  return ctx;
}

const start = new Date(2026, 10, 29, 23, 30, 0).getTime();
const pauseAt = start + 14 * 60000;
const resumeAt = pauseAt + 5000;
const finishAt = resumeAt + 60000;

// Classic: 14-minute pause survives localStorage round-trip and resumes the same record.
{
  const store = storage();
  const first = classicContext(start, store);
  first.pomState.running = true;
  first.pomState.endAt = start + 15 * 60000;
  first.startClassicFocusSegment(start);
  first.persistClassicPomodoro();
  const runningRefresh = classicContext(start + 2 * 60000, store);
  runningRefresh.restoreClassicPomodoro();
  assert.equal(runningRefresh.pomState.running, true, 'Classic refresh restores a running timer');
  assert.equal(runningRefresh.pomState.remaining, 13 * 60, 'Classic running refresh recalculates remaining time from endAt');
  assert.equal(runningRefresh.state.pomodoroLog[0].minutes, 2, 'Classic running refresh checkpoints elapsed time');
  runningRefresh.pomState.running = false;
  runningRefresh.pomState.remaining = 60;
  runningRefresh.pomState.endAt = 0;
  runningRefresh.pauseClassicFocusSegment(pauseAt, true);
  assert.equal(runningRefresh.state.pomodoroLog[0].minutes, 14);
  const saved = JSON.parse(store.getItem('classic-pomo'));
  assert.equal(saved.running, false);
  assert.equal(saved.remaining, 60);
  assert.equal(saved.focusSession.segments.length, 1);

  const refreshed = classicContext(resumeAt, store);
  refreshed.restoreClassicPomodoro();
  assert.equal(refreshed.pomState.running, false, 'Classic refresh restores paused state');
  assert.equal(refreshed.pomState.remaining, 60, 'Classic refresh restores remaining timer value');
  assert.equal(refreshed.state.pomodoroLog[0].minutes, 14, 'Classic refresh restores logged elapsed time');
  refreshed.pomState.running = true;
  refreshed.pomState.endAt = resumeAt + 60000;
  refreshed.startClassicFocusSegment(resumeAt);
  refreshed.persistClassicPomodoro();
  refreshed.pomState.running = false;
  refreshed.pomState.remaining = 0;
  refreshed.pomState.endAt = 0;
  refreshed.pauseClassicFocusSegment(finishAt, true);
  assert.equal(refreshed.state.pomodoroLog.length, 1, 'Classic resume updates the same session/day row');
  assert.equal(refreshed.state.pomodoroLog[0].minutes, 15);
  refreshed.finishClassicFocusSession(finishAt, true);
  assert.equal(refreshed.state.pomodoroLog.length, 1, 'Classic completion does not duplicate the row');
  assert.equal(refreshed.state.pomodoroLog[0].completed, true);
  assert.equal(JSON.parse(store.getItem('classic-pomo')).focusSession, null, 'Classic clears only the active session after commit');
}

// Enterprise: same pause/refresh/resume/complete lifecycle and all-time totals.
{
  const store = storage();
  const first = enterpriseContext(start, store);
  first.state.pomoRunning = true;
  first.pomoEndAt = start + 15 * 60000;
  first.startEnterpriseFocusSegment(start);
  first.persistEnterprisePomodoroSession();
  const runningRefresh = enterpriseContext(start + 2 * 60000, store);
  runningRefresh.restoreEnterprisePomodoroSession();
  assert.equal(runningRefresh.state.pomoRunning, true, 'Enterprise refresh restores a running timer');
  assert.equal(runningRefresh.state.pomoTimeRemaining, 13 * 60, 'Enterprise running refresh recalculates remaining time from endAt');
  assert.equal(runningRefresh.state.pomodoroLog[0].minutes, 2, 'Enterprise running refresh checkpoints elapsed time');
  runningRefresh.state.pomoRunning = false;
  runningRefresh.state.pomoTimeRemaining = 60;
  runningRefresh.pomoEndAt = 0;
  runningRefresh.pauseEnterpriseFocusSegment(pauseAt, true);
  assert.equal(runningRefresh.state.pomodoroLog[0].minutes, 14);
  assert.equal(runningRefresh.state.pomodoroStats.totalMins, 114, 'Enterprise preserves legacy all-time minutes and adds the partial session once');
  assert.equal(runningRefresh.state.pomodoroStats.sessions, 5, 'Enterprise does not count a paused partial session as completed');
  const saved = JSON.parse(store.getItem('enterprise-pomo'));
  assert.equal(saved.running, false);
  assert.equal(saved.remaining, 60);

  const refreshed = enterpriseContext(resumeAt, store);
  refreshed.restoreEnterprisePomodoroSession();
  assert.equal(refreshed.state.pomoRunning, false, 'Enterprise refresh restores paused state');
  assert.equal(refreshed.state.pomoTimeRemaining, 60, 'Enterprise refresh restores remaining timer value');
  assert.equal(refreshed.state.pomodoroLog[0].minutes, 14, 'Enterprise refresh restores logged elapsed time');
  refreshed.state.pomoRunning = true;
  refreshed.pomoEndAt = resumeAt + 60000;
  refreshed.startEnterpriseFocusSegment(resumeAt);
  refreshed.persistEnterprisePomodoroSession();
  refreshed.state.pomoRunning = false;
  refreshed.state.pomoTimeRemaining = 0;
  refreshed.pomoEndAt = 0;
  refreshed.pauseEnterpriseFocusSegment(finishAt, true);
  assert.equal(refreshed.state.pomodoroLog.length, 1, 'Enterprise resume updates the same session/day row');
  assert.equal(refreshed.state.pomodoroLog[0].minutes, 15);
  refreshed.finishEnterpriseFocusSession(finishAt, true);
  assert.equal(refreshed.state.pomodoroLog.length, 1, 'Enterprise completion does not duplicate the row');
  assert.equal(refreshed.state.pomodoroLog[0].completed, true);
  assert.equal(refreshed.state.pomodoroStats.totalMins, 115, 'Enterprise all-time total preserves its legacy baseline and updates from the single session log');
  assert.equal(refreshed.state.pomodoroStats.sessions, 6, 'Enterprise completed session count increments once without counting the partial pause');
  assert.equal(JSON.parse(store.getItem('enterprise-pomo')).focusSession, null, 'Enterprise clears only the active session after commit');
}

console.log('NexOS 5.1.0 Classic + Enterprise pause/refresh/resume/complete lifecycle tests passed.');
