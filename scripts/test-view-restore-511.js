const assert = require('assert');
const fs = require('fs');
const path = require('path');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const classic = read('public/app.js');
const enterprise = read('public/index-redesign.html');

assert.match(classic, /const CLASSIC_LAST_VIEW_KEY = 'nexos_last_view_classic_v1'/, 'Classic has a separate persisted view key');
assert.match(classic, /function rememberClassicView\(name\)[\s\S]*?localStorage\.setItem\(CLASSIC_LAST_VIEW_KEY, name\)/, 'Classic saves the active destination');
assert.match(classic, /function restoreClassicLastView\(\)[\s\S]*?switchView\(name\)/, 'Classic restores a previously selected regular view');
assert.match(classic, /function restoreClassicLastView\(\)[\s\S]*?target\.classList\.contains\('active'\)/, 'Classic avoids re-switching an already active view');
assert.match(classic, /function restoreClassicLastView\(\)[\s\S]*?openStudyStudio\(\)/, 'Classic can restore Study Studio');
assert.match(classic, /if \(!askQuickStart && new URLSearchParams\(location\.search\)\.get\('study'\) !== 'revision'\) restoreClassicLastView\(\)/, 'Classic preserves first-run and explicit revision startup flows');
assert.match(classic, /function openStudyStudio\(opts\)[\s\S]*?rememberClassicView\('study'\)/, 'Direct Classic Study Studio entry is remembered');

assert.match(enterprise, /const ENTERPRISE_LAST_VIEW_KEY = 'nexos_last_view_enterprise_v1'/, 'Enterprise has a separate persisted view key');
assert.match(enterprise, /function rememberEnterpriseView\(name\)[\s\S]*?localStorage\.setItem\(ENTERPRISE_LAST_VIEW_KEY, name\)/, 'Enterprise saves the active destination');
assert.match(enterprise, /function restoreEnterpriseLastView\(\)[\s\S]*?switchNexusView\(name, \{ skipRecent: true \}\)/, 'Enterprise restores a previously selected regular view');
assert.match(enterprise, /function restoreEnterpriseLastView\(\)[\s\S]*?target\.classList\.contains\('active'\)/, 'Enterprise avoids re-switching an already active view');
assert.match(enterprise, /function restoreEnterpriseLastView\(\)[\s\S]*?openStudyStudio\(\)/, 'Enterprise can restore Study Studio');
assert.match(enterprise, /if \(new URLSearchParams\(location\.search\)\.get\('study'\) !== 'revision'\) restoreEnterpriseLastView\(\)/, 'Enterprise preserves explicit revision startup flow');
assert.match(enterprise, /function openStudyStudio\(opts\)[\s\S]*?rememberEnterpriseView\('study'\)/, 'Direct Enterprise Study Studio entry is remembered');

console.log('NexOS 5.1.1 last-view restore tests passed.');
