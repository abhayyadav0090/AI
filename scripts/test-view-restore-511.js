const assert = require('assert');
const fs = require('fs');
const path = require('path');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const classic = read('public/app.js');
const enterprise = read('public/index-redesign.html');

assert.match(classic, /const CLASSIC_LAST_VIEW_KEY = 'nexos_session_view_classic_v1'/, 'Classic has a session-scoped active view key');
assert.match(classic, /function rememberClassicView\(name\)[\s\S]*?sessionStorage\.setItem\(CLASSIC_LAST_VIEW_KEY, name\)/, 'Classic stores the active destination in sessionStorage');
assert.match(classic, /function restoreClassicLastView\(\)[\s\S]*?localStorage\.removeItem\('nexos_last_view_classic_v1'\)/, 'Classic clears legacy durable view key');
assert.match(classic, /function restoreClassicLastView\(\)[\s\S]*?if \(!isClassicReloadNavigation\(\)\)[\s\S]*?sessionStorage\.removeItem\(CLASSIC_LAST_VIEW_KEY\)/, 'Classic fresh launch clears transient state and starts on Home');
assert.match(classic, /function restoreClassicLastView\(\)[\s\S]*?switchView\(name\)/, 'Classic restores a previously selected regular view on reload');
assert.match(classic, /function restoreClassicLastView\(\)[\s\S]*?target\.classList\.contains\('active'\)/, 'Classic avoids re-switching an already active view');
assert.match(classic, /function restoreClassicLastView\(\)[\s\S]*?openStudyStudio\(\)/, 'Classic can restore Study Studio on reload');
assert.match(classic, /if \(!askQuickStart && new URLSearchParams\(location\.search\)\.get\('study'\) !== 'revision'\) restoreClassicLastView\(\)/, 'Classic preserves first-run and explicit revision startup flows');
assert.match(classic, /function openStudyStudio\(opts\)[\s\S]*?rememberClassicView\('study'\)/, 'Direct Classic Study Studio entry is remembered in sessionStorage');
assert.match(classic, /async function logout\(\)\s*\{[\s\S]*?sessionStorage\.removeItem\(CLASSIC_LAST_VIEW_KEY\)/, 'Classic logout clears transient session view before reload');
const applyClassicSlice = classic.slice(classic.indexOf('function applyClassicAdaptiveOnBoot('), classic.indexOf('function applyClassicAdaptiveVisuals('));
assert.doesNotMatch(applyClassicSlice, /switchView\(/, 'Classic adaptive boot never overrides fresh launch Home with startupBehavior=last or custom landingView');

assert.match(enterprise, /const ENTERPRISE_LAST_VIEW_KEY = 'nexos_session_view_enterprise_v1'/, 'Enterprise has a session-scoped active view key');
assert.match(enterprise, /function rememberEnterpriseView\(name\)[\s\S]*?sessionStorage\.setItem\(ENTERPRISE_LAST_VIEW_KEY, name\)/, 'Enterprise stores the active destination in sessionStorage');
assert.match(enterprise, /function restoreEnterpriseLastView\(\)[\s\S]*?localStorage\.removeItem\('nexos_last_view_enterprise_v1'\)/, 'Enterprise clears legacy durable view key');
assert.match(enterprise, /function restoreEnterpriseLastView\(\)[\s\S]*?if \(!isEnterpriseReloadNavigation\(\)\)[\s\S]*?sessionStorage\.removeItem\(ENTERPRISE_LAST_VIEW_KEY\)/, 'Enterprise fresh launch clears transient state and starts on Home');
assert.match(enterprise, /function restoreEnterpriseLastView\(\)[\s\S]*?switchNexusView\(name, \{ skipRecent: true \}\)/, 'Enterprise restores a previously selected regular view on reload');
assert.match(enterprise, /function restoreEnterpriseLastView\(\)[\s\S]*?target\.classList\.contains\('active'\)/, 'Enterprise avoids re-switching an already active view');
assert.match(enterprise, /function restoreEnterpriseLastView\(\)[\s\S]*?openStudyStudio\(\)/, 'Enterprise can restore Study Studio on reload');
assert.match(enterprise, /if \(new URLSearchParams\(location\.search\)\.get\('study'\) !== 'revision'\) restoreEnterpriseLastView\(\)/, 'Enterprise preserves explicit revision startup flow');
assert.match(enterprise, /function openStudyStudio\(opts\)[\s\S]*?rememberEnterpriseView\('study'\)/, 'Direct Enterprise Study Studio entry is remembered in sessionStorage');
const initEntAdaptiveSlice = enterprise.slice(enterprise.indexOf('function initEnterpriseAdaptiveOnBoot('), enterprise.indexOf('function applyEnterpriseAdaptiveVisuals('));
assert.doesNotMatch(initEntAdaptiveSlice, /switchNexusView\(/, 'Enterprise adaptive boot never overrides fresh launch Home with startupBehavior=last or custom landingView');

const manifest = JSON.parse(read('public/manifest.json'));
const sw = read('public/sw.js');
assert.strictEqual(manifest.start_url, '/', 'PWA manifest start_url targets root Home launch');
assert.strictEqual(manifest.display, 'standalone', 'PWA manifest declares standalone display mode');
assert.match(sw, /cache:\s*'reload'/, 'Service Worker precache bypasses stale HTTP cache during shell upgrades');
assert.match(sw, /cache:\s*'no-cache'/, 'Service Worker background navigation refresh revalidates HTML cleanly');

console.log('NexOS 5.1.1 launch-vs-refresh session view tests passed.');
