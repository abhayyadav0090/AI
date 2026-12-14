const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const H = require('../lib/frontend/habits.js');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// 1. Daily habit with createdKey + pending today fairness
const dailyHabit = {
  id: 'd1',
  name: 'Morning Run',
  color: '#5CC6A5',
  createdKey: '2026-11-01',
  checks: {
    '2026-11-01': true,
    '2026-11-02': true,
    // missed Nov 3, 4, 5, 6 (4-day worst gap)
    '2026-11-07': true,
    '2026-11-08': true
    // missed Nov 9, 10, 11 (3-day current gap; Nov 12 pending)
  }
};
const stPending = H.stats(dailyHabit, '2026-11-12');
assert.strictEqual(stPending.startedKnown, true);
assert.strictEqual(stPending.startKey, '2026-11-01');
assert.strictEqual(stPending.pendingToday, true);
assert.strictEqual(stPending.trackedDays, 11);
assert.strictEqual(stPending.completedDays, 4);
assert.strictEqual(stPending.missedDays, 7);
assert.strictEqual(stPending.worstMiss, 4);
assert.strictEqual(stPending.currentMiss, 3);
assert.strictEqual(stPending.best, 2);
assert.strictEqual(stPending.current, 0);
assert.strictEqual(stPending.sinceStartRate, 36);

// Ticking today settles today immediately and resets current miss streak
const dailyCheckedToday = { ...dailyHabit, checks: { ...dailyHabit.checks, '2026-11-12': true } };
const stToday = H.stats(dailyCheckedToday, '2026-11-12');
assert.strictEqual(stToday.pendingToday, false);
assert.strictEqual(stToday.trackedDays, 12);
assert.strictEqual(stToday.completedDays, 5);
assert.strictEqual(stToday.missedDays, 7);
assert.strictEqual(stToday.worstMiss, 4);
assert.strictEqual(stToday.currentMiss, 0);
assert.strictEqual(stToday.current, 1);
assert.strictEqual(stToday.sinceStartRate, 42);

// 2. Added today with no checks yet should NOT report 1 missed day
const addedToday = { id: 'd2', createdKey: '2026-11-12', checks: {} };
const stNew = H.stats(addedToday, '2026-11-12');
assert.strictEqual(stNew.startedKnown, true);
assert.strictEqual(stNew.trackedDays, 0);
assert.strictEqual(stNew.completedDays, 0);
assert.strictEqual(stNew.missedDays, 0);
assert.strictEqual(stNew.worstMiss, 0);
assert.strictEqual(stNew.currentMiss, 0);
assert.strictEqual(stNew.pendingToday, true);

// 3. Added 5 days ago with zero checks -> 5 missed days and worstMiss 5
const untouched = { id: 'd3', createdKey: '2026-11-07', checks: {} };
const stUntouched = H.stats(untouched, '2026-11-12');
assert.strictEqual(stUntouched.trackedDays, 5);
assert.strictEqual(stUntouched.missedDays, 5);
assert.strictEqual(stUntouched.worstMiss, 5);
assert.strictEqual(stUntouched.currentMiss, 5);

// 4. Backfilled check-in earlier than createdKey pulls startDay back
const backfilled = {
  id: 'd4',
  createdKey: '2026-11-10',
  checks: { '2026-11-08': true, '2026-11-12': true }
};
const stBack = H.stats(backfilled, '2026-11-12');
assert.strictEqual(stBack.startKey, '2026-11-08');
assert.strictEqual(stBack.trackedDays, 5);
assert.strictEqual(stBack.completedDays, 2);
assert.strictEqual(stBack.missedDays, 3);
assert.strictEqual(stBack.worstMiss, 3);

// 5. Legacy habit with no createdKey and empty checks stays honest (0 missed, not fabricated)
const legacy = { id: 'd5', checks: {} };
const stLegacy = H.stats(legacy, '2026-11-12');
assert.strictEqual(stLegacy.startedKnown, false);
assert.strictEqual(stLegacy.startKey, '');
assert.strictEqual(stLegacy.trackedDays, 0);
assert.strictEqual(stLegacy.missedDays, 0);
assert.strictEqual(stLegacy.worstMiss, 0);

// 6. Weekly-goal habit (goal: 3) evaluates week misses & ignores impossible partial Sunday onboarding week
const weekly = {
  id: 'w1',
  goal: 3,
  createdKey: '2026-10-18', // Sunday -> only 1 day left in that Mon-Sun week (< 3)
  checks: {
    // Week Oct 19..25: 3 checks -> met
    '2026-10-19': true, '2026-10-21': true, '2026-10-23': true,
    // Week Oct 26..Nov 1: 1 check -> missed
    '2026-10-27': true,
    // Week Nov 2..8: 0 checks -> missed (2 in a row)
    // Week Nov 9..15: 3 checks -> met
    '2026-11-09': true, '2026-11-11': true, '2026-11-14': true
  }
};
const stWk = H.stats(weekly, '2026-11-15');
assert.strictEqual(stWk.mode, 'week');
assert.strictEqual(stWk.weeksTracked, 4);
assert.strictEqual(stWk.weeksMet, 2);
assert.strictEqual(stWk.weeksMissed, 2);
assert.strictEqual(stWk.worstMiss, 2);
assert.strictEqual(stWk.currentMiss, 0);
assert.strictEqual(stWk.missedCount, 2);
assert.strictEqual(stWk.sinceStartRate, 50);

// Weekly heatmap does NOT mark rest days in met weeks as missed
const wkHeat = H.heatmapHtml(weekly, '2026-11-15', '#0A84FF');
assert.strictEqual((wkHeat.match(/<i\b/g) || []).length, 364);
assert.ok(wkHeat.includes('<i title="2026-11-10"></i>'), 'rest day in a met week stays neutral');
assert.ok(wkHeat.includes('<i class="hm-miss" title="2026-11-03"></i>'), 'unticked day inside a missed week shows hm-miss');

// 7. Daily heatmap preserves 364 cells, classifies pre-start vs missed vs done vs future
const dailyHeat = H.heatmapHtml(dailyHabit, '2026-11-12', '#5CC6A5');
assert.strictEqual((dailyHeat.match(/<i\b/g) || []).length, 364);
assert.strictEqual((dailyHeat.match(/hm-on/g) || []).length, 4);
assert.strictEqual((dailyHeat.match(/hm-miss/g) || []).length, 7);
assert.strictEqual((dailyHeat.match(/hm-future/g) || []).length, 3); // Fri/Sat/Sun after Thu Nov 12
assert.ok(dailyHeat.includes('class="hm-pre" title="2026-10-31"'), 'days before startDay use hm-pre');
assert.ok(dailyHeat.includes('class="hm-miss" title="2026-11-03"'), 'missed tracked day uses hm-miss');

// 8. Weakest weekday insight detects consistently missed weekday
const skipMondays = { id: 'm1', createdKey: '2026-10-19', checks: {} };
for (let d = H.dayNum('2026-10-19'); d <= H.dayNum('2026-11-08'); d++) {
  const dow = ((d + 3) % 7 + 7) % 7; // 0 = Monday
  if (dow !== 0) {
    const key = new Date(d * 86400000).toISOString().slice(0, 10);
    skipMondays.checks[key] = true;
  }
}
const insMon = H.insights(skipMondays, '2026-11-08');
assert.strictEqual(insMon.weakestWeekday, 'Monday');
assert.strictEqual(insMon.weakestMisses, 3);

// 9. Summary backward compatibility + overallSummary + rowSummaryHtml + detailHtml
assert.deepStrictEqual(H.summary([], '2026-11-12'), { active: 0, doneToday: 0, bestCurrent: 0, rate30: 0, total: 0 });
const ov = H.overallSummary([dailyHabit, weekly], '2026-11-12');
assert.strictEqual(ov.dailyMissed, 7);
assert.strictEqual(ov.weeklyMissed, 2);
assert.strictEqual(ov.worstValue, 4);
const sum1Arg = H.summaryHtml(H.summary([dailyHabit], '2026-11-12'));
assert.ok(!sum1Arg.includes('Days missed'), '1-arg summaryHtml preserves legacy 4 cards');
const sum2Arg = H.summaryHtml(H.summary([dailyHabit], '2026-11-12'), ov);
assert.ok(sum2Arg.includes('Days missed') && sum2Arg.includes('Worst miss streak'));

const rowHtml = H.rowSummaryHtml(dailyHabit, '2026-11-12');
assert.ok(rowHtml.includes('Worst gap: 4 days'));
assert.ok(rowHtml.includes('3 days missed in a row'));
assert.ok(rowHtml.includes('7 missed'));

const detHtml = H.detailHtml(dailyHabit, '2026-11-12', '#5CC6A5');
assert.ok(detHtml.includes('Completed') && detHtml.includes('4 days'));
assert.ok(detHtml.includes('Missed') && detHtml.includes('7 days'));
assert.ok(detHtml.includes('Best streak') && detHtml.includes('2 days'));
assert.ok(detHtml.includes('Worst miss streak') && detHtml.includes('4 days'));
assert.ok(detHtml.includes('habit-detail-insight'));
assert.ok(detHtml.includes('Last done:'));

// 10. Classic + Enterprise stamp createdKey on new habits; recover.html preserves it; CSS rules present
const appJs = read('public/app.js');
assert.ok(appJs.includes('created: Date.now(), createdKey: today()'), 'Classic stamps created & createdKey on habits');
const entHtml = read('public/enterprise.css') + '\n' + read('public/enterprise.js');
assert.ok(entHtml.includes('created: Date.now(), createdKey: localDateKey()'), 'Enterprise stamps created & createdKey on habits');
assert.ok(entHtml.includes('.habit-detail-kpis') && entHtml.includes('.habit-hm i.hm-miss'), 'Enterprise CSS styles detail KPIs & missed cells');
const recHtml = read('public/recover.html');
assert.ok(recHtml.includes('h.createdKey'), 'Recovery Center preserves habit createdKey');
const css = read('public/style.css');
assert.ok(css.includes('.habit-detail-kpis') && css.includes('.habit-hm i.hm-miss'), 'Classic CSS styles detail KPIs & missed cells');
const designCss = read('public/design.css');
assert.ok(designCss.includes('.habit-detail-kpi.tone-miss') && designCss.includes('.habit-hm i.hm-miss'), 'Design themes style habit analytics');

// Verify vm execution cleanly compiles without leaking global pollution
vm.runInNewContext(read('lib/frontend/habits.js'), { window: { addEventListener() {} } });

async function runBrowserHabitCheck() {
  if (process.env.NEXOS_SKIP_BROWSER === '1') return;
  const browserPath = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].filter(Boolean).find((p) => fs.existsSync(p));
  if (!browserPath) return;

  const http = require('http');
  const os = require('os');
  const { spawn } = require('child_process');
  const app = require('../server.js');
  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexos-hab-'));
  const port = 19910 + Math.floor(Math.random() * 600);
  const chrome = spawn(browserPath, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + port, '--user-data-dir=' + tmpDir, 'about:blank'], { stdio: 'ignore' });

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
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params?.exceptionDetails?.text || 'Runtime exception');
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'Eval failed');
      return r.result?.value;
    };
    const waitFor = async (pred) => {
      const dead = Date.now() + 8000;
      while (Date.now() < dead) { if (await evalJs('!!(' + pred + ')')) return; await new Promise((r) => setTimeout(r, 60)); }
      throw new Error('Timeout waiting for: ' + pred);
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });

    // Classic Habits live check on 375px mobile viewport
    await send('Page.navigate', { url: base + '/' });
    await waitFor('document.readyState === "complete" && typeof startGuest === "function"');
    await evalJs('startGuest()');
    await waitFor('document.getElementById("new-habit-input")');
    const cRes = await evalJs(`(() => {
      if (typeof finishQuickStart === 'function') finishQuickStart(true);
      switchView('habits');
      document.getElementById('new-habit-input').value = 'Hydrate 2L';
      addHabit();
      const created = state.habits.find(h => h.name === 'Hydrate 2L');
      const hasCreatedKey = /^\\d{4}-\\d{2}-\\d{2}$/.test(created.createdKey);
      const d = new Date();
      const past = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 5);
      const pastKey = past.getFullYear() + '-' + String(past.getMonth() + 1).padStart(2, '0') + '-' + String(past.getDate()).padStart(2, '0');
      created.createdKey = pastKey;
      created.checks = { [pastKey]: true };
      renderHabits();
      toggleHabitDetail(created.id);
      return {
        hasCreatedKey,
        summaryCards: document.querySelectorAll('#habit-summary .habit-stat').length,
        kpiTiles: document.querySelectorAll('.habit-detail-kpi').length,
        missCells: document.querySelectorAll('.habit-hm i.hm-miss').length,
        overflow: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.strictEqual(cRes.hasCreatedKey, true, 'Classic stamps createdKey');
    assert.strictEqual(cRes.summaryCards, 6, 'Classic renders 6 summary KPI cards');
    assert.strictEqual(cRes.kpiTiles, 4, 'Classic detail panel renders 4 scoreboard tiles');
    assert.strictEqual(cRes.missCells, 4, 'Classic heatmap highlights missed days with .hm-miss');
    assert.strictEqual(cRes.overflow, false, 'Classic Habits mobile 375px has zero horizontal overflow');

    // Enterprise Habits live check on 375px mobile viewport
    await send('Page.navigate', { url: base + '/enterprise' });
    await waitFor('document.readyState === "complete" && typeof switchNexusView === "function" && typeof submitNewHabitModal === "function"');
    const eRes = await evalJs(`(() => {
      switchNexusView('habits');
      openNewHabitModal();
      document.getElementById('new-habit-modal-name').value = 'Evening Walk';
      submitNewHabitModal();
      const created = state.habits.find(h => h.name === 'Evening Walk');
      const hasCreatedKey = /^\\d{4}-\\d{2}-\\d{2}$/.test(created.createdKey);
      const d = new Date();
      const past = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 4);
      const pastKey = past.getFullYear() + '-' + String(past.getMonth() + 1).padStart(2, '0') + '-' + String(past.getDate()).padStart(2, '0');
      created.createdKey = pastKey;
      created.checks = { [pastKey]: true };
      renderHabits();
      toggleHabitDetail(created.id);
      return {
        hasCreatedKey,
        summaryCards: document.querySelectorAll('#habit-summary .habit-stat').length,
        kpiTiles: document.querySelectorAll('.habit-detail-kpi').length,
        missCells: document.querySelectorAll('.habit-hm i.hm-miss').length,
        overflow: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.strictEqual(eRes.hasCreatedKey, true, 'Enterprise stamps createdKey');
    assert.strictEqual(eRes.summaryCards, 6, 'Enterprise renders 6 summary KPI cards');
    assert.strictEqual(eRes.kpiTiles, 4, 'Enterprise detail panel renders 4 scoreboard tiles');
    assert.strictEqual(eRes.missCells, 3, 'Enterprise heatmap highlights missed days with .hm-miss');
    assert.strictEqual(eRes.overflow, false, 'Enterprise Habits mobile 375px has zero horizontal overflow');
    assert.deepStrictEqual(errors, [], 'Zero runtime errors in browser habit checks');
  } finally {
    try { ws && ws.close(); } catch {}
    try { chrome.kill(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
}

runBrowserHabitCheck().then(() => {
  console.log('Habit completed/missed/worst-streak analytics & UI tests passed.');
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
