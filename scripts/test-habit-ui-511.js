const assert = require('assert');
const fs = require('fs');
const path = require('path');
const NexHabits = require('../lib/frontend/habits.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const today = '2026-12-01';
const todayNum = NexHabits.dayNum(today);
const checks = {};
for (let offset = 5; offset >= 1; offset--) {
  const key = new Date((todayNum - offset) * 86400000).toISOString().slice(0, 10);
  checks[key] = true;
}
const habit = { id: 'habit-ui-511', name: 'Read book 4 pages every evening', checks };
const stats = NexHabits.stats(habit, today);
const html = NexHabits.rowSummaryHtml(habit, today);

assert.strictEqual(stats.current, 5, 'current streak remains sourced from NexHabits.stats');
assert.strictEqual(stats.best, 5, 'best streak remains sourced from NexHabits.stats');
assert.strictEqual(stats.total, 5, 'total remains the all-time check-in count');
assert.match(html, /5-day streak/, 'current streak is clearly labeled');
assert.match(html, /Best: 5 days/, 'best streak is separately labeled');
assert.match(html, /71%/, '30-day rate is rendered from the shared calculation');
assert.match(html, /5 check-ins/, 'all-time total is not mislabeled as last-30-days');
assert.match(html, /role="progressbar"/, 'completion rail exposes progressbar semantics');
assert.match(html, /aria-valuenow="71"/, 'progressbar value matches the displayed percentage');

const weekly = NexHabits.rowSummaryHtml({
  goal: 3,
  checks: {
    '2026-11-23': true,
    '2026-11-24': true,
    '2026-11-25': true,
    '2026-11-30': true,
    '2026-12-01': true
  }
}, today);
assert.match(weekly, /2\/3 this week/, 'weekly-goal habits show the exact current-week check-in count');

const classicJs = read('public/app.js');
const classicCss = read('public/style.css');
const enterprise = read('public/enterprise.css') + '\n' + read('public/enterprise.js');
assert.match(classicJs, /NexHabits\.rowSummaryHtml\(h, today\(\)\)/, 'Classic uses the shared renderer');
assert.match(enterprise, /NexHabits\.rowSummaryHtml\(h, localDateKey\(\)\)/, 'Enterprise uses the shared renderer');
assert.match(classicCss, /grid-template-columns: minmax\(260px, 320px\)/, 'Classic allocates a wider habit information column');
assert.match(classicCss, /\.habit-name\s*\{[^}]*white-space:\s*normal/s, 'Classic habit names wrap instead of being forced to one line');
assert.match(enterprise, /grid-template-columns: minmax\(280px, 340px\)/, 'Enterprise allocates a wider habit information column');
assert.match(enterprise, /\.habit-name-text\s*\{[^}]*white-space:\s*normal/s, 'Enterprise habit names wrap instead of being forced to one line');

console.log('NexOS 5.1.1 habit data-view tests passed.');
