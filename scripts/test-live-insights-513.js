#!/usr/bin/env node
'use strict';
// NexOS 5.1.3 — Live Insights data accuracy, time-boundary separation, complete pending context,
// streak honesty, multi-account isolation, view-switch/reload consistency & CDP E2E tests.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const ROOT = path.resolve(__dirname, '..');
const habitsLib = require('../lib/frontend/habits.js');
require('../lib/frontend/focus-session.js');
const ctxLib = require('../lib/frontend/workspace-context.js');

function findBrowser() {
  for (const p of [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean)) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.errors = [];
    this.badResponses = [];
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message || JSON.stringify(m.error)));
        else resolve(m.result);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params?.exceptionDetails;
        this.errors.push(d?.exception?.description || d?.text || 'Runtime exception');
      } else if (m.method === 'Network.responseReceived') {
        const r = m.params?.response;
        if (r && r.url && r.url.startsWith('http://127.0.0.1:') && r.status >= 400) {
          const expectedGuest401 = r.status === 401 && /\/api\/(bootstrap|state|chats|push\/preferences|study\/)/.test(r.url);
          if (!expectedGuest401) this.badResponses.push(`${r.status} ${r.url}`);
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
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'Eval failed');
    }
    return r.result?.value;
  }
  async waitFor(pred, ms = 10000) {
    const s = Date.now();
    while (Date.now() - s < ms) {
      if (await this.eval(`Boolean(${pred})`)) return;
      await new Promise((r) => setTimeout(r, 40));
    }
    throw new Error(`Timed out waiting for ${pred}`);
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

async function waitWs(port) {
  const s = Date.now();
  while (Date.now() - s < 8000) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
      const p = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (p) return p.webSocketDebuggerUrl;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('Timed out waiting for browser DevTools WS');
}

function daysAgoMs(todayDateIso, daysBack, hh = 10, mm = 0, tzOffsetMinutes = 330) {
  const [y, m, d] = todayDateIso.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d - daysBack, hh, mm, 0) - tzOffsetMinutes * 60000;
  return utc;
}

(async () => {
  // ── 1) Task statistics & time-period separation (Reproduction: 22 lifetime vs 0 today + timezone/midnight) ──
  {
    const td = '2026-12-06'; // Sunday (Mon start is 2026-11-30)
    const oldDoneTasks = Array.from({ length: 20 }, (_, i) => ({
      id: `old_${i}`,
      title: `Past task ${i + 1}`,
      col: 'done',
      priority: 'medium',
      doneAt: daysAgoMs(td, 10 + i, 14, 0),
    }));
    const undatedDoneTasks = [
      { id: 'undated_1', title: 'Legacy completed 1', col: 'done', priority: 'low' },
      { id: 'undated_2', title: 'Legacy completed 2', stage: 'done', priority: 'high', doneAt: null },
    ];
    const reproState = {
      tasks: [
        ...oldDoneTasks,
        ...undatedDoneTasks,
        { id: 'act_1', title: 'JS lecture notes', col: 'todo', priority: 'high', due: td },
        { id: 'act_2', title: 'TSI lecture prep', col: 'inprogress', priority: 'high', due: '2026-12-05' },
      ],
      habits: [
        { id: 'h1', name: 'JavaScript lecture', checks: {}, goal: 7, streak: 99 },
        { id: 'h2', name: 'TSI lecture', checks: {}, goal: 7 },
        { id: 'h3', name: 'Solve 2 coding problems', checks: {}, goal: 7 },
        { id: 'h4', name: 'Evening revision', checks: {}, goal: 7 },
        { id: 'h5', name: 'Read technical notes', checks: {}, goal: 7 },
        { id: 'h6', name: 'Morning hydration', checks: { [td]: true }, goal: 7 },
        { id: 'h7', name: 'Paused legacy habit', checks: {}, archived: true, goal: 7 },
        { id: 'h8', name: 'Gym 3x week', checks: { '2026-11-30': true, '2026-12-02': true, '2026-12-04': true }, goal: 3 },
      ],
      pomodoroLog: [
        { date: '2026-12-01', minutes: 50, sessionId: 's_prev', completed: true },
      ],
      pomodoroStats: { totalMins: 50, sessions: 1, streak: 3 },
      notes: [],
    };

    const ctx = ctxLib.buildWorkspaceContext({
      state: reproState,
      study: { available: true, reviews: [{ id: 'r1', topic: 'TSI Complexity', dueAt: daysAgoMs(td, 1) }], examPlans: [], documents: [] },
      now: daysAgoMs(td, 0, 15, 0),
      timeZone: 'Asia/Kolkata',
      focusConfigMinutes: 25,
    });

    assert.equal(ctx.meta.todayKey, td);
    assert.equal(ctx.meta.weekStartKey, '2026-11-30', 'Monday start for Sunday 2026-12-06');
    assert.equal(ctx.tasks.completedTodayCount, 0, '22 lifetime done tasks must NEVER count as completed today');
    assert.equal(ctx.tasks.completedThisWeekCount, 0, 'tasks from >=10 days ago and undated tasks must not count this week');
    assert.equal(ctx.tasks.completedLifetimeCount, 22);
    assert.equal(ctx.tasks.completedUndatedCount, 2);
    assert.equal(ctx.tasks.activeCount, 2);
    assert.equal(ctx.tasks.overdueCount, 1);
    assert.equal(ctx.focus.todayMinutes, 0);
    assert.equal(ctx.focus.thisWeekMinutes, 50);
    assert.equal(ctx.focus.currentFocusStreakDays, 0, 'no focus yesterday or today means 0 current focus streak even when stats.streak was 3');
    assert.equal(ctx.streaks.focusSessionsProtectHabitStreaks, false);
    assert.equal(ctx.habits.completedTodayCount, 1);
    assert.ok(!ctx.habits.pendingToday.some((h) => h.name === 'Morning hydration'), 'Completed habit is never reported as pending');
    assert.equal(ctx.habits.pendingActionableCount, 5, 'All 5 pending required habits preserved (not truncated to 2)');
    assert.deepEqual(
      ctx.habits.pendingActionable.map((h) => h.name),
      ['JavaScript lecture', 'TSI lecture', 'Solve 2 coding problems', 'Evening revision', 'Read technical notes'],
    );
    assert.equal(ctx.habits.optionalWeeklyRestDayCount, 1, '3/3 weekly habit already met is separated from required pending');
    assert.equal(ctx.habits.pausedCount, 1, 'Paused/archived habit separated');
    assert.equal(ctx.habits.streaksAtRiskCount, 0, 'Stale stored h.streak:99 must not create fake active streak at risk');
    assert.ok(ctx.promptSummary.includes('Completed TODAY (2026-12-06): 0'));
    assert.ok(ctx.promptSummary.includes('Completed ALL-TIME (lifetime account history, NOT today): 22'));
    for (const expectedName of ['JavaScript lecture', 'TSI lecture', 'Solve 2 coding problems', 'Evening revision', 'Read technical notes', 'TSI Complexity']) {
      assert.ok(ctx.promptSummary.includes(expectedName), `promptSummary preserves "${expectedName}"`);
    }

    // Buggy message must fail validation across all three dimensions (22 today, DSA hallucination, unsupported streak claim)
    const badMsg = "You've knocked out an impressive 22 tasks today, but with zero focus time and your JS and DSA lectures still pending, start a 25-minute Pomodoro session right now to protect your active streaks.";
    const checkBad = ctxLib.validateInsightText(badMsg, ctx);
    assert.equal(checkBad.valid, false);
    assert.ok(checkBad.reasons.some((r) => r.includes('LIFETIME_COUNT_ATTRIBUTED_TO_TODAY:22')), `Caught 22 lifetime leak: ${JSON.stringify(checkBad.reasons)}`);
    assert.ok(checkBad.reasons.some((r) => r.includes('STREAK') || r === 'POMODORO_CANNOT_PROTECT_HABIT_STREAKS' || r === 'NO_STREAKS_AT_RISK_TODAY'),
      `Caught unsupported streak claim: ${JSON.stringify(checkBad.reasons)}`);
    assert.ok(checkBad.reasons.some((r) => r.includes('UNGROUNDED_LECTURE_NAME:DSA')), `Caught DSA substitution for TSI: ${JSON.stringify(checkBad.reasons)}`);

    // Zero active streaks case explicitly emits UNSUPPORTED_STREAK_CLAIM_NO_ACTIVE_STREAKS
    const zeroStreakCtx = ctxLib.buildWorkspaceContext({
      state: { tasks: reproState.tasks, habits: [{ id: 'hx', name: 'JavaScript lecture', checks: {}, goal: 7, streak: 99 }], pomodoroLog: [], notes: [] },
      now: daysAgoMs(td, 0, 15, 0),
      timeZone: 'Asia/Kolkata',
    });
    assert.ok(ctxLib.validateInsightText('Start Pomodoro to protect your active streaks.', zeroStreakCtx).reasons.includes('UNSUPPORTED_STREAK_CLAIM_NO_ACTIVE_STREAKS'));

    // Honest grounded message passes validation
    const goodMsg = 'You have completed 0 tasks today (22 completed all-time) with 0 min focused today. Your JavaScript lecture, TSI lecture, TSI Complexity review, and 3 other pending habits remain open today.';
    const checkGood = ctxLib.validateInsightText(goodMsg, ctx);
    assert.equal(checkGood.valid, true, `Grounded insight failed validation: ${JSON.stringify(checkGood.reasons)}`);
  }

  // ── 2) Mixed today + weekly + lifetime, midnight boundary & different timezones ──
  {
    const mixedNow = Date.parse('2026-12-02T19:00:00Z'); // IST: 2026-12-03 00:30 (Thursday); New York: 2026-12-02 14:00 (Wednesday)
    const istDone = Date.parse('2026-12-02T18:45:00Z'); // 2026-12-03 00:15 IST (same day in IST, prior day in UTC!)
    const prevWed = Date.parse('2026-12-02T12:00:00Z'); // 2026-12-02 17:30 IST (this Mon-Sun week, NOT today in IST)
    const olderMonth = Date.parse('2026-11-15T10:00:00Z');
    const mixedState = {
      tasks: [
        { id: 't1', title: 'After IST midnight task', col: 'done', doneAt: istDone },
        { id: 't2', title: 'Earlier this week task', col: 'done', doneAt: prevWed },
        { id: 't3', title: 'Last month task', col: 'done', doneAt: olderMonth },
      ],
      habits: [
        { id: 'hb_live', name: 'Read nightly', checks: { '2026-12-01': true, '2026-12-02': true }, goal: 7 },
      ],
      pomodoroLog: [{ date: '2026-12-02', minutes: 25 }],
      notes: [],
    };
    const istCtx = ctxLib.buildWorkspaceContext({ state: mixedState, study: { available: true }, now: mixedNow, timeZone: 'Asia/Kolkata' });
    assert.equal(istCtx.meta.todayKey, '2026-12-03');
    assert.equal(istCtx.tasks.completedTodayCount, 1, 'After IST midnight belongs to 2026-12-03 in IST');
    assert.equal(istCtx.tasks.completedThisWeekCount, 2, 'Includes both Dec 3 and Dec 2 in Mon-Sun week starting 2026-11-30');
    assert.equal(istCtx.tasks.completedLifetimeCount, 3);
    assert.equal(istCtx.focus.todayMinutes, 0, 'Pomodoro on Dec 2 is 0 today after IST midnight');
    assert.equal(istCtx.habits.streaksAtRiskCount, 1, 'Daily habit done Dec 1 & Dec 2 has active 2-day streak at risk on Dec 3');
    assert.equal(istCtx.habits.pendingActionable[0].currentStreak, 2);

    const nyCtx = ctxLib.buildWorkspaceContext({ state: mixedState, study: { available: true }, now: mixedNow, timeZone: 'America/New_York' });
    assert.equal(nyCtx.meta.todayKey, '2026-12-02');
    assert.equal(nyCtx.tasks.completedTodayCount, 2, 'Both Dec 2 NYC tasks count today in America/New_York');
    assert.equal(nyCtx.focus.todayMinutes, 25);

    // Real empty workspace
    const emptyCtx = ctxLib.buildWorkspaceContext({ state: { tasks: [], habits: [], notes: [], pomodoroLog: [] }, study: { available: true }, now: mixedNow, timeZone: 'Asia/Kolkata' });
    assert.equal(emptyCtx.tasks.completedTodayCount, 0);
    assert.equal(emptyCtx.tasks.completedLifetimeCount, 0);
    assert.ok(/No tasks, habits, or study items/i.test(ctxLib.buildGroundedLocalInsight(emptyCtx)));

    // >24 active tasks & >50 pending habits never lie about totals
    const largeState = {
      tasks: Array.from({ length: 30 }, (_, i) => ({ id: `lt_${i}`, title: `Open Task ${i + 1}`, col: 'todo', priority: 'medium' })),
      habits: Array.from({ length: 55 }, (_, i) => ({ id: `lh_${i}`, name: `Habit ${i + 1}`, checks: {}, goal: 7 })),
      pomodoroLog: [],
    };
    const largeCtx = ctxLib.buildWorkspaceContext({ state: largeState, study: { available: true }, todayKey: '2026-12-06' });
    assert.equal(largeCtx.tasks.activeCount, 30, 'Active task count never truncated at 24');
    assert.equal(largeCtx.habits.pendingActionableCount, 55, 'All 55 pending habits counted');
    assert.ok(largeCtx.promptSummary.includes('(+5 more of 55 pending total)'), 'Explicitly labels total pending count when capped');
    assert.equal(ctxLib.validateInsightText('You have only 2 pending habits remaining.', largeCtx).valid, false);
  }

  // ── 3) Backend Express Integration: /api/insights, /api/chat, Self-Correction, Unavailable Data & Multi-Account Isolation ──
  {
    const users = new Map();
    const userAId = new mongoose.Types.ObjectId().toString();
    const userBId = new mongoose.Types.ObjectId().toString();
    users.set(userAId, { _id: userAId, name: 'Account Alpha', email: 'alpha@example.com', sessionsValidAfter: null });
    users.set(userBId, { _id: userBId, name: 'Account Beta', email: 'beta@example.com', sessionsValidAfter: null });

    const statesByUser = new Map([
      [userAId, {
        userId: userAId,
        data: {
          tasks: [
            ...Array.from({ length: 22 }, (_, i) => ({ id: `a_done_${i}`, title: `Alpha Historic ${i}`, col: 'done', doneAt: Date.now() - 8 * 86400000 })),
            { id: 'a_open_1', title: 'Watch Alpha TSI lecture', col: 'todo', priority: 'high' },
          ],
          habits: [
            { id: 'ah1', name: 'Alpha JS lecture', checks: {}, goal: 7 },
            { id: 'ah2', name: 'Alpha TSI lecture', checks: {}, goal: 7 },
            { id: 'ah3', name: 'Alpha Secret Habit 3', checks: {}, goal: 7 },
            { id: 'ah4', name: 'Alpha Habit 4', checks: {}, goal: 7 },
          ],
          pomodoroLog: [],
          notes: [],
        },
      }],
      [userBId, {
        userId: userBId,
        data: {
          tasks: [
            { id: 'b_done_1', title: 'Beta Today Done', col: 'done', doneAt: Date.now() },
            { id: 'b_open_1', title: 'Beta Deployment Check', col: 'todo', priority: 'medium' },
          ],
          habits: [
            { id: 'bh1', name: 'Beta Habit Done', checks: { [ctxLib.localDateKey(Date.now(), 'Asia/Kolkata')]: true }, goal: 7 },
          ],
          pomodoroLog: [{ date: ctxLib.localDateKey(Date.now(), 'Asia/Kolkata'), minutes: 30, sessionId: 'b_s1', completed: true }],
          notes: [],
        },
      }],
    ]);
    const studyReviewsByUser = new Map([
      [userAId, [{ _id: new mongoose.Types.ObjectId(), topic: 'Alpha TSI Graph Module', dueAt: new Date(Date.now() - 3600000) }]],
      [userBId, [{ _id: new mongoose.Types.ObjectId(), topic: 'Beta Kernel Review', dueAt: new Date(Date.now() - 3600000) }]],
    ]);
    const examPlansByUser = new Map([
      [userAId, [{ title: 'Alpha Finals', subject: 'CS', examDate: new Date(Date.now() + 5 * 86400000), dailyMinutes: 60, topics: ['JavaScript lecture', 'TSI lecture'], completedTopics: [] }]],
      [userBId, []],
    ]);
    const docsByUser = new Map([[userAId, []], [userBId, []]]);

    const makeQuery = (result) => ({
      sort() { return this; },
      limit() { return this; },
      skip() { return this; },
      select() { return this; },
      lean: async () => result,
    });

    const app = require('../server.js');
    const UserModel = mongoose.model('User');
    const UserStateModel = mongoose.model('UserState');
    const ChatModel = mongoose.model('Chat');
    const ReviewModel = mongoose.model('StudyReview');
    const PlanModel = mongoose.model('StudyExamPlan');
    const DocModel = mongoose.model('StudyDocument');
    const PushPrefModel = mongoose.model('PushPreference');

    const orig = {
      UserFindById: UserModel.findById,
      StateFindOne: UserStateModel.findOne,
      ChatFindOne: ChatModel.findOne,
      ChatSave: ChatModel.prototype.save,
      ReviewFind: ReviewModel.find,
      PlanFind: PlanModel.find,
      DocFind: DocModel.find,
      PushPrefFindOne: PushPrefModel.findOne,
      connState: mongoose.connection.readyState,
      fetch: global.fetch,
      jwtSecret: process.env.JWT_SECRET,
      geminiKey: process.env.GEMINI_API_KEY,
    };

    let simulateStudyOutage = false;
    let geminiCalls = [];
    const savedGeminiReplyMode = { mode: 'buggy-then-fixed' };

    try {
      process.env.JWT_SECRET = 'test_secret_513_insights';
      process.env.GEMINI_API_KEY = 'test_gemini_key_513';
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      UserModel.findById = (id) => makeQuery(users.get(String(id)) || null);
      UserStateModel.findOne = (q) => makeQuery(statesByUser.get(String(q.userId)) || null);
      PushPrefModel.findOne = () => makeQuery({ timeZone: 'Asia/Kolkata' });
      ReviewModel.find = (q) => {
        if (simulateStudyOutage) {
          return {
            sort() { return this; },
            limit() { return this; },
            select() { return this; },
            lean: async () => { throw new Error('Simulated Study DB timeout'); },
          };
        }
        return makeQuery(studyReviewsByUser.get(String(q.userId)) || []);
      };
      PlanModel.find = (q) => makeQuery(examPlansByUser.get(String(q.userId)) || []);
      DocModel.find = (q) => makeQuery(docsByUser.get(String(q.userId)) || []);
      ChatModel.prototype.save = async function () { return this; };

      global.fetch = async (url, init = {}) => {
        if (String(url).includes('generativelanguage.googleapis.com')) {
          const reqBody = JSON.parse(init.body || '{}');
          const sysText = reqBody.systemInstruction?.parts?.[0]?.text || '';
          const userText = (reqBody.contents || []).map((c) => c.parts?.[0]?.text || '').join('\n');
          geminiCalls.push({ url: String(url), sysText, userText });

          let textReply = 'Grounded response.';
          if (savedGeminiReplyMode.mode === 'buggy-then-fixed') {
            if (!userText.includes('IMPORTANT CORRECTION NEEDED')) {
              textReply = "You've knocked out an impressive 22 tasks today, but with zero focus time and your JS and DSA lectures still pending, start a 25-minute Pomodoro session right now to protect your active streaks.";
            } else {
              textReply = 'Today shows 0 completed tasks (22 completed across history) and 0m focused; prioritize your JavaScript lecture, TSI lecture, Alpha TSI Graph Module review, and remaining 2 open habits.';
            }
          } else if (savedGeminiReplyMode.mode === 'always-buggy') {
            textReply = 'You completed 22 tasks today with your DSA lecture pending to protect active streaks.';
          } else if (savedGeminiReplyMode.mode === 'beta-clean') {
            textReply = 'Beta completed 1 task today with 30m deep focus and all habits done; review Beta Kernel Review next.';
          }

          return {
            ok: true,
            status: 200,
            json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: textReply }] } }] }),
          };
        }
        return orig.fetch(url, init);
      };

      const srv = http.createServer(app);
      await new Promise((r) => srv.listen(0, '127.0.0.1', r));
      const base = `http://127.0.0.1:${srv.address().port}`;
      const tokA = jwt.sign({ id: userAId }, process.env.JWT_SECRET);
      const tokB = jwt.sign({ id: userBId }, process.env.JWT_SECRET);

      try {
        // Test self-correction loop on Account A
        const resA = await orig.fetch(`${base}/api/insights`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: `token=${tokA}` },
          body: JSON.stringify({ timeZone: 'Asia/Kolkata', nowMs: Date.now() }),
        });
        assert.equal(resA.status, 200);
        const bodyA = await resA.json();
        assert.equal(geminiCalls.length, 2, 'Buggy first draft triggers automatic self-correction retry');
        assert.equal(bodyA.contextSummary.completedTodayCount, 0);
        assert.equal(bodyA.contextSummary.completedLifetimeCount, 22);
        assert.equal(bodyA.contextSummary.pendingHabitsCount, 4);
        assert.ok(bodyA.contextSummary.pendingLecturesCount >= 3);
        assert.ok(!/22 tasks today/i.test(bodyA.insight), 'Final insight never labels 22 lifetime tasks as today');
        assert.ok(!/DSA/i.test(bodyA.insight) && /TSI/i.test(bodyA.insight), 'Final insight keeps TSI verbatim');

        // Test hard fail-safe fallback when retry also hallucinates
        savedGeminiReplyMode.mode = 'always-buggy';
        const resFallback = await orig.fetch(`${base}/api/insights`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: `token=${tokA}` },
          body: JSON.stringify({ timeZone: 'Asia/Kolkata', nowMs: Date.now() }),
        });
        const bodyFallback = await resFallback.json();
        assert.equal(bodyFallback.fallbackUsed, true, 'Unreliable AI retry falls back to verified local summary');
        assert.ok(bodyFallback.insight.includes('0 tasks completed today') && bodyFallback.insight.includes('22 completed tasks'));

        // Test multi-account isolation on Account B
        geminiCalls = [];
        savedGeminiReplyMode.mode = 'beta-clean';
        const resB = await orig.fetch(`${base}/api/insights`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: `token=${tokB}` },
          body: JSON.stringify({ timeZone: 'Asia/Kolkata', nowMs: Date.now() }),
        });
        assert.equal(resB.status, 200);
        const bodyB = await resB.json();
        assert.equal(bodyB.contextSummary.completedTodayCount, 1);
        assert.equal(bodyB.contextSummary.completedLifetimeCount, 1);
        assert.equal(bodyB.contextSummary.todayFocusMinutes, 30);
        const betaPrompt = geminiCalls[0].userText;
        assert.ok(betaPrompt.includes('Beta Kernel Review') && !betaPrompt.includes('Alpha TSI') && !betaPrompt.includes('Alpha Secret Habit'),
          'Account B prompt must NEVER include Account A tasks, habits, or Study Studio items');

        // Cross-account spoofing rejected (403 on mismatched userId, 409 on mismatched accountEmail)
        const spoofIdRes = await orig.fetch(`${base}/api/insights`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: `token=${tokB}` },
          body: JSON.stringify({ userId: userAId }),
        });
        assert.equal(spoofIdRes.status, 403, 'Mismatched userId in body rejected with 403');
        const spoofEmailRes = await orig.fetch(`${base}/api/insights`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: `token=${tokB}` },
          body: JSON.stringify({ accountEmail: 'alpha@example.com', workspaceState: { tasks: [] } }),
        });
        assert.equal(spoofEmailRes.status, 409, 'Mismatched accountEmail in body rejected with 409');

        // Study DB outage: explicitly marked UNAVAILABLE without invented numbers
        simulateStudyOutage = true;
        geminiCalls = [];
        savedGeminiReplyMode.mode = 'beta-clean';
        const resOutage = await orig.fetch(`${base}/api/insights`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: `token=${tokB}` },
          body: JSON.stringify({ timeZone: 'Asia/Kolkata', nowMs: Date.now() }),
        });
        assert.equal(resOutage.status, 200);
        assert.ok(geminiCalls[0].userText.includes('Study Studio status: UNAVAILABLE'), 'Outage explicitly surfaces UNAVAILABLE status');
        simulateStudyOutage = false;

        // Chat server enrichment isolation: Account B /api/chat enriches with Beta Study data ONLY
        geminiCalls = [];
        const chatBRes = await orig.fetch(`${base}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: `token=${tokB}` },
          body: JSON.stringify({ message: 'What is pending for my studies today?', system: 'Basic test context' }),
        });
        assert.equal(chatBRes.status, 200);
        assert.ok(geminiCalls[0].sysText.includes('Beta Kernel Review'), '/api/chat includes authenticated user Study Studio reviews');
        assert.ok(!geminiCalls[0].sysText.includes('Alpha TSI'), '/api/chat isolates Study Studio data per req.userId');
      } finally {
        await new Promise((r) => srv.close(r));
      }
    } finally {
      UserModel.findById = orig.UserFindById;
      UserStateModel.findOne = orig.StateFindOne;
      ChatModel.findOne = orig.ChatFindOne;
      ChatModel.prototype.save = orig.ChatSave;
      ReviewModel.find = orig.ReviewFind;
      PlanModel.find = orig.PlanFind;
      DocModel.find = orig.DocFind;
      PushPrefModel.findOne = orig.PushPrefFindOne;
      Object.defineProperty(mongoose.connection, 'readyState', { value: orig.connState, configurable: true });
      global.fetch = orig.fetch;
      if (orig.jwtSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = orig.jwtSecret;
      if (orig.geminiKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = orig.geminiKey;
    }
  }

  // ── 4) End-to-End Headless Browser CDP Verification (Classic + Enterprise refresh, view switching & guest fallback) ──
  const browserPath = findBrowser();
  assert.ok(browserPath, 'Chrome/Edge must be available for Live Insights browser tests');

  const todayIso = ctxLib.localDateKey(Date.now(), 'Asia/Kolkata');
  const fiveDaysAgo = Date.now() - 5 * 86400000;
  let browserWorkspaceState = {
    seeded: true,
    tasks: [
      ...Array.from({ length: 22 }, (_, i) => ({ id: `h_done_${i}`, title: `Historic task ${i + 1}`, col: 'done', priority: 'medium', doneAt: fiveDaysAgo - i * 3600000 })),
      { id: 'c_open_1', title: 'Complete JavaScript lecture', col: 'todo', priority: 'high', due: todayIso },
      { id: 'c_open_2', title: 'Review TSI lecture', col: 'inprogress', priority: 'high' },
    ],
    habits: [
      { id: 'ch_1', name: 'JavaScript lecture', checks: {}, goal: 7, streak: 55 },
      { id: 'ch_2', name: 'TSI lecture', checks: {}, goal: 7 },
      { id: 'ch_3', name: 'Practice problems', checks: {}, goal: 7 },
      { id: 'ch_4', name: 'Evening recap', checks: {}, goal: 7 },
    ],
    pomodoroLog: [],
    pomodoroStats: { totalToday: 0, sessionsToday: 0, longestStreak: 0 },
    notes: [],
  };

  let mockInsightHitCount = 0;
  const authUser = { _id: 'u_browser_513', name: 'Browser QA', email: 'qa513@example.com', picture: '' };
  const mockSrv = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const parsed = () => { try { return JSON.parse(body || '{}'); } catch (_) { return {}; } };
      if (reqUrl.pathname === '/api/bootstrap') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ user: authUser, state: browserWorkspaceState, workspaceRev: 1, workspaceUpdatedAt: new Date().toISOString(), aiConfigured: true }));
        return;
      }
      if (reqUrl.pathname === '/api/state' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ state: browserWorkspaceState, rev: 1, updatedAt: new Date().toISOString() }));
        return;
      }
      if (reqUrl.pathname === '/api/state' && req.method === 'PUT') {
        const b = parsed();
        if (b && b.state) browserWorkspaceState = b.state;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, rev: 2, updatedAt: new Date().toISOString() }));
        return;
      }
      if (reqUrl.pathname === '/api/chats' || reqUrl.pathname === '/api/push/preferences' || reqUrl.pathname.startsWith('/api/study/')) {
        if (reqUrl.pathname === '/api/study/reviews') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ items: [{ id: 'sr1', topic: 'TSI Lecture Review', dueAt: new Date(Date.now() - 60000).toISOString() }], due: 1 }));
          return;
        }
        if (reqUrl.pathname === '/api/study/plans') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ plans: [] }));
          return;
        }
        if (reqUrl.pathname === '/api/study/docs') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ docs: [{ id: 'd1', title: 'TSI Course Notes.pdf', subject: 'TSI' }] }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ chats: [], enabled: false, reminderTime: '09:00' }));
        return;
      }
      if (reqUrl.pathname === '/api/insights' && req.method === 'POST') {
        mockInsightHitCount++;
        const b = parsed();
        const bCtx = ctxLib.buildWorkspaceContext({
          state: b.workspaceState || browserWorkspaceState,
          study: { available: true, reviews: [{ id: 'sr1', topic: 'TSI Lecture Review', dueAt: Date.now() - 60000 }], examPlans: [], documents: [{ id: 'd1', title: 'TSI Course Notes.pdf', subject: 'TSI' }] },
          now: b.nowMs || Date.now(),
          todayKey: b.todayKey || todayIso,
          timeZone: b.timeZone || 'Asia/Kolkata',
          focusConfigMinutes: b.focusConfigMinutes || 25,
        });
        const text = `Verified insight: ${bCtx.tasks.completedTodayCount} completed today (${bCtx.tasks.completedLifetimeCount} all-time), ${bCtx.focus.todayMinutes}m focus today, ${bCtx.habits.pendingActionableCount} habits pending (${bCtx.habits.pendingActionable.map((h) => h.name).join(', ')}).`;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text, insight: text, validated: true, fallbackUsed: false }));
        return;
      }
      if (reqUrl.pathname === '/api/config') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ googleClientId: '' }));
        return;
      }
      let rel = reqUrl.pathname === '/' || reqUrl.pathname === '/classic' || reqUrl.pathname === '/classic/' ? '/index.html'
        : (reqUrl.pathname === '/enterprise' || reqUrl.pathname === '/redesign' ? '/enterprise.html' : reqUrl.pathname);
      const cleanRel = rel.replace(/^\/+/, '');
      const fp = cleanRel.startsWith('lib/frontend/')
        ? path.join(ROOT, cleanRel)
        : cleanRel.startsWith('docs/icons/')
          ? path.join(ROOT, cleanRel)
          : cleanRel === 'favicon.ico'
            ? path.join(ROOT, 'docs', 'icons', 'favicon.ico')
            : path.join(ROOT, 'public', cleanRel);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const ext = path.extname(fp).toLowerCase();
        const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime });
        fs.createReadStream(fp).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });
  });
  await new Promise((r) => mockSrv.listen(0, '127.0.0.1', r));
  const mockBase = `http://127.0.0.1:${mockSrv.address().port}`;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexos-insights-cdp-'));
  const dbgPort = 9310 + Math.floor(Math.random() * 400);
  const chrome = spawn(browserPath, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${profileDir}`, 'about:blank',
  ], { stdio: 'ignore' });

  let cdp;
  try {
    const wsUrl = await waitWs(dbgPort);
    cdp = new CDP(wsUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    // Classic verified flow + view change + reload
    await cdp.send('Page.navigate', { url: `${mockBase}/classic` });
    await cdp.waitFor('document.readyState === "complete" && typeof getDailyInsight === "function" && typeof buildSystemContext === "function" && state.tasks.length >= 24');
    await cdp.eval('getDailyInsight()');
    await cdp.waitFor('(document.getElementById("ai-insight-text")?.textContent || "").includes("Verified insight:")');
    const classicBefore = await cdp.eval('({ sys: buildSystemContext(), insight: document.getElementById("ai-insight-text").textContent })');
    assert.ok(classicBefore.sys.includes('Completed TODAY'), 'Classic system context uses explicit Completed TODAY label');
    assert.ok(!classicBefore.sys.includes('Completed today (22)'), 'Classic system context no longer prints Completed today (22)');
    assert.ok(classicBefore.sys.includes('TSI Lecture Review') && classicBefore.sys.includes('Practice problems'), 'Classic context preserves Study reviews and all pending habits');
    assert.ok(classicBefore.insight.includes('0 completed today (22 all-time)') && classicBefore.insight.includes('4 habits pending'), `Classic insight reflects accurate baseline: ${classicBefore.insight}`);

    // Complete one task on Kanban, switch back to Dashboard, verify Live Insight refreshes & reflects 1 completed today!
    await cdp.eval('switchView("kanban"); completeTask("c_open_1"); switchView("dashboard");');
    await cdp.waitFor('(document.getElementById("ai-insight-text")?.textContent || "").includes("1 completed today (23 all-time)")');
    await cdp.eval('(async () => { await pushState(); })()');

    // Page reload preserves updated state in Classic context
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof buildSystemContext === "function" && state.tasks.length >= 24');
    const classicAfterReload = await cdp.eval('buildSystemContext()');
    assert.ok(classicAfterReload.includes(`Completed TODAY (${todayIso}): 1`) || /Completed TODAY \([^)]+\): 1/.test(classicAfterReload),
      'Post-reload Classic buildSystemContext retains 1 completed today');

    // Account-switch DOM & cache isolation check + Guest local fallback check in Classic
    await cdp.eval('(async () => { await getDailyInsight(); })()');
    await cdp.waitFor('(document.getElementById("ai-insight-text")?.textContent || "").includes("Verified insight:")');
    await cdp.eval('clearClassicInsightState();');
    const clearedInsightText = await cdp.eval('document.getElementById("ai-insight-text").textContent');
    assert.equal(clearedInsightText, 'Get one AI-powered insight about your day.', 'Account reset clears stale Classic insight DOM text');

    await cdp.eval(`
      window.localStorage.setItem('nexos_guest_mode_v1', '1');
      currentUser = { name: 'Guest', guest: true };
      classicAuthenticatedFromServer = false;
      state = { tasks: [{ id: 'gt1', title: 'Watch Guest TSI lecture', col: 'todo', priority: 'high' }, { id: 'gt2', title: 'Old done', col: 'done', doneAt: Date.now() - 86400000 * 5 }], habits: [{ id: 'gh1', name: 'Habit G', checks: {} }], pomodoroLog: [] };
      getDailyInsight();
    `);
    const guestInsightText = await cdp.eval('document.getElementById("ai-insight-text").textContent');
    assert.ok(guestInsightText.includes('Watch Guest TSI lecture') && guestInsightText.includes('Sign in with Google'),
      `Guest insight runs locally without failing: ${guestInsightText}`);
    await cdp.eval(`window.localStorage.removeItem('nexos_guest_mode_v1');`);

    // Enterprise verified flow + real streak check + view change + reload
    await cdp.send('Page.navigate', { url: `${mockBase}/enterprise` });
    await cdp.waitFor('document.readyState === "complete" && typeof enterpriseWorkspaceContext === "function" && state.tasks.length >= 24 && (document.getElementById("dash-ai-insight-text")?.textContent || "").includes("Verified insight:")');
    const entInitial = await cdp.eval('({ insight: document.getElementById("dash-ai-insight-text").textContent, sys: enterpriseWorkspaceContext() })');
    assert.ok(entInitial.sys.includes('Practice problems') && entInitial.sys.includes('Evening recap'), 'Enterprise context lists all pending habits');
    assert.ok(entInitial.sys.includes('"streak":0') || !entInitial.sys.includes('streak 55'), 'Enterprise context computes live streak (0) instead of stale stored 55');
    assert.ok(entInitial.insight.includes('1 completed today (23 all-time)'), `Enterprise initial insight accurate: ${entInitial.insight}`);

    // Toggle a habit checked in Habits pane and switch back to Dashboard
    await cdp.eval('switchNexusView("habits"); toggleHabitCheck("ch_3", today()); switchNexusView("dashboard");');
    await cdp.waitFor('(document.getElementById("dash-ai-insight-text")?.textContent || "").includes("3 habits pending")');

    // Reload Enterprise and verify insight updates cleanly with zero stale 4 habits pending
    await cdp.eval('if (enterpriseSession.saveTimer) { clearTimeout(enterpriseSession.saveTimer); }');
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor('document.readyState === "complete" && typeof enterpriseWorkspaceContext === "function" && (document.getElementById("dash-ai-insight-text")?.textContent || "").includes("Verified insight:")');
    const entAfterReload = await cdp.eval('document.getElementById("dash-ai-insight-text").textContent');
    assert.ok(entAfterReload.includes('3 habits pending'), `Enterprise insight preserved 3 pending habits across reload: ${entAfterReload}`);
    assert.ok(mockInsightHitCount >= 4, 'Both Classic and Enterprise triggered real /api/insights requests');
    assert.equal(cdp.errors.length, 0, `Zero browser runtime errors: ${JSON.stringify(cdp.errors)}`);
    assert.equal(cdp.badResponses.length, 0, `Zero HTTP >=400 responses: ${JSON.stringify(cdp.badResponses)}`);
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill('SIGKILL'); } catch (_) {}
    await new Promise((r) => mockSrv.close(r));
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log('NexOS 5.1.3 Live Insights data accuracy, backend validation, isolation & CDP tests passed.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
