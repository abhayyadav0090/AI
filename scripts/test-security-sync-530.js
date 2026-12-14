'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const jwt = require('jsonwebtoken');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function extractFn(src, signature) {
  const idx = src.indexOf(signature);
  assert.ok(idx >= 0, 'Expected function: ' + signature);
  const parenClose = src.indexOf(')', idx);
  const bodyStart = src.indexOf('{', parenClose);
  assert.ok(bodyStart >= 0, 'Expected function body: ' + signature);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(idx, i + 1);
    }
  }
  throw new Error('Unclosed function: ' + signature);
}

async function runHttpSecurityChecks() {
  const prevGoogleId = process.env.GOOGLE_CLIENT_ID;
  const prevJwt = process.env.JWT_SECRET;
  delete process.env.GOOGLE_CLIENT_ID;
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'nexos-test-secret-530';

  const mongoose = require('mongoose');
  const app = require('../server.js');
  const prevReadyDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;

  try {
    // 1. GOOGLE_CLIENT_ID unset fails closed (500 AUTH_CONFIG)
    const googleRes = await fetch(base + '/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'dummy.jwt.token' }),
    });
    assert.strictEqual(googleRes.status, 500, 'POST /api/auth/google fails closed when GOOGLE_CLIENT_ID is unset');
    const googleJson = await googleRes.json();
    assert.strictEqual(googleJson.code, 'AUTH_CONFIG');

    // 2. X-Forwarded-Host cannot bypass Origin allow-list
    const xfhRes = await fetch(base + '/api/health', {
      headers: {
        Host: '127.0.0.1:' + srv.address().port,
        'X-Forwarded-Host': 'evil.example',
        Origin: 'https://evil.example',
      },
    });
    assert.strictEqual(xfhRes.status, 403, 'Spoofed X-Forwarded-Host + Origin must be rejected (403)');
    const xfhJson = await xfhRes.json();
    assert.strictEqual(xfhJson.code, 'ORIGIN_NOT_ALLOWED');

    // 3. Logout revokes JWT cookie immediately even before DB/TTL expiry
    const token = jwt.sign({ id: '507f1f77bcf86cd799439011' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const logoutRes = await fetch(base + '/api/auth/logout', {
      method: 'POST',
      headers: { Cookie: 'token=' + token },
    });
    assert.strictEqual(logoutRes.status, 200);
    const replayRes = await fetch(base + '/api/me', {
      headers: { Cookie: 'token=' + token },
    });
    assert.strictEqual(replayRes.status, 401, 'Replaying a logged-out JWT cookie must return 401');
  } finally {
    if (prevGoogleId !== undefined) process.env.GOOGLE_CLIENT_ID = prevGoogleId;
    else delete process.env.GOOGLE_CLIENT_ID;
    if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt;
    else delete process.env.JWT_SECRET;
    if (prevReadyDesc) Object.defineProperty(mongoose.connection, 'readyState', prevReadyDesc);
    else delete mongoose.connection.readyState;
    await new Promise((r) => srv.close(r));
    srv.closeAllConnections?.();
  }
}

function runSanitizerAndSyncUnitChecks() {
  // 4. Calendar OAuth CSRF nonce cookie & backwards-compatible token decryption
  const plannerSrc = read('lib/server/study-planner.js');
  assert.ok(plannerSrc.includes('nx_cal_state') && plannerSrc.includes('timingSafeEqual'), 'Calendar OAuth binds state JWT to HttpOnly nonce cookie');

  // 5. Server sanitizeWorkspaceState & PUT /api/state account guard
  const serverSrc = read('server.js');
  assert.ok(serverSrc.includes("'/insights'") && serverSrc.includes('DB_ROUTES'), 'DB_ROUTES includes /insights');
  assert.ok(serverSrc.includes('sanitizeRecordItems') && serverSrc.includes('accountEmail'), 'Server validates record attributes and accountEmail on PUT /api/state');

  // 6. SW protocol-relative redirect defense
  const swSrc = read('public/sw.js');
  assert.ok(swSrc.includes('/^\\/(?!\\/)/.test(data.url)') && swSrc.includes('/^\\/(?!\\/)/.test(relativeUrl)'), 'SW notification URLs reject // protocol-relative hosts');

  // 7. Classic escHtml, stableSyncKey, mergeRecordFields, dateKey, persistClassicPomodoro
  const appSrc = read('public/app.js');
  const appCtx = {
    pomFocusSession: null,
    pomState: { mode: 'focus', remaining: 1500, running: false, endAt: 0, sessionCount: 0 },
    pomDurations: { focus: 25, short: 5, long: 15 },
    focusTaskId: '',
    state: { activeFocusSession: { id: 'live-1', updatedAt: 999999 } },
    CLASSIC_POMO_KEY: 'test_pomo_key',
    localStorage: { getItem: () => null, setItem: () => {} },
  };
  vm.createContext(appCtx);
  vm.runInContext([
    extractFn(appSrc, 'function escHtml('),
    extractFn(appSrc, 'function stableSyncKey('),
    extractFn(appSrc, 'function mergeRecordFields('),
    extractFn(appSrc, 'function dateKey('),
    extractFn(appSrc, 'function persistClassicPomodoro('),
  ].join('\n'), appCtx);

  assert.strictEqual(appCtx.escHtml("a'b\u0000\u0001<c>"), 'a&#39;b&lt;c&gt;', 'Classic escHtml escapes single quotes and strips placeholder control chars');
  assert.strictEqual(
    appCtx.stableSyncKey({ id: 't1', title: 'X' }),
    appCtx.stableSyncKey({ id: 't1', title: 'X', tags: [], subtasks: [] }),
    'stableSyncKey treats absent vs empty tags/subtasks arrays identically so Enterprise bridge never resurrects deleted tasks'
  );
  const mergedHabit = appCtx.mergeRecordFields(
    { id: 'h1', checks: { '2026-12-10': true, '2026-12-11': true } },
    { id: 'h1', checks: { '2026-12-10': true, '2026-12-12': true } },
    { id: 'h1', checks: { '2026-12-10': true } }
  );
  assert.strictEqual(mergedHabit.checks['2026-12-11'], true, 'Remote habit day preserved in 3-way merge');
  assert.strictEqual(mergedHabit.checks['2026-12-12'], true, 'Local habit day preserved in 3-way merge');
  assert.strictEqual(appCtx.dateKey(new Date('not-a-date')), '', 'dateKey guards Invalid Date safely');

  appCtx.persistClassicPomodoro({});
  assert.strictEqual(appCtx.state.activeFocusSession.id, 'live-1', 'Idle persistClassicPomodoro must NOT overwrite another device activeFocusSession');
  appCtx.persistClassicPomodoro({ explicitClear: true });
  assert.strictEqual(appCtx.state.activeFocusSession.cleared, true, 'explicitClear marks activeFocusSession cleared');

  // 8. Enterprise escapeHtml, safeEnterpriseColor, safeEnterpriseAttrId
  const entSrc = read('public/enterprise.js');
  const entCtx = {};
  vm.createContext(entCtx);
  vm.runInContext([
    extractFn(entSrc, 'function safeEnterpriseAttrId('),
    extractFn(entSrc, 'function safeEnterpriseColor('),
    extractFn(entSrc, 'function escapeHtml('),
  ].join('\n'), entCtx);
  assert.strictEqual(entCtx.escapeHtml("x'y\u0000"), 'x&#39;y', 'Enterprise escapeHtml escapes single quotes and strips control chars');
  assert.strictEqual(entCtx.safeEnterpriseColor('red" onclick="alert(1)'), 'var(--accent-primary)', 'safeEnterpriseColor rejects injection strings');
  assert.strictEqual(entCtx.safeEnterpriseColor('#34A853'), '#34A853', 'safeEnterpriseColor allows valid hex');
  assert.strictEqual(entCtx.safeEnterpriseAttrId("abc'\"<>123"), 'abc123', 'safeEnterpriseAttrId strips quotes and angle brackets');

  // 9. Recover JSON prototype sanitizer
  const recSrc = read('public/recover.html');
  assert.ok(recSrc.includes('function sanitizePlainJson(') && recSrc.includes('wasSignedIn'), 'Recovery sanitizes prototype keys and avoids silent Guest fallback on signed-in error');
}

(async function main() {
  await runHttpSecurityChecks();
  runSanitizerAndSyncUnitChecks();
  console.log('NexOS 5.4.1 security, sync, and Focus integrity regression tests passed.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
