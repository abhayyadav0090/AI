'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const readme = read('README.md');
const api = read('mds/API.md');
const docs = read('lib/server/study.js');
const mindmaps = read('lib/server/study-mindmap.js');
const planner = read('lib/server/study-planner.js');
const routeChecks = [
  [docs, "router.get('/docs'", 'GET /api/study/docs'],
  [docs, "router.post('/docs'", 'POST /api/study/docs'],
  [docs, "router.post('/ask'", 'POST /api/study/ask'],
  [docs, "router.post('/quiz'", 'POST /api/study/quiz'],
  [docs, "router.post('/flashcards'", 'POST /api/study/flashcards'],
  [mindmaps, "router.get('/mindmaps'", 'GET /api/study/mindmaps'],
  [mindmaps, "router.post('/mindmaps/generate'", 'POST /api/study/mindmaps/generate'],
  [mindmaps, "router.post('/mindmaps'", 'POST /api/study/mindmaps'],
  [mindmaps, "router.put('/mindmaps/:id'", 'PUT /api/study/mindmaps/:id'],
  [planner, "router.get('/reviews'", 'GET /api/study/reviews'],
  [planner, "router.post('/reviews'", 'POST /api/study/reviews'],
  [planner, "router.post('/reviews/:id/rate'", 'POST /api/study/reviews/:id/rate'],
  [planner, "router.get('/plans'", 'GET /api/study/plans'],
  [planner, "router.post('/plans'", 'POST /api/study/plans'],
  [planner, "router.get('/plans/:id/schedule'", 'GET /api/study/plans/:id/schedule'],
  [planner, "router.get('/plans/:id/calendar.ics'", 'GET /api/study/plans/:id/calendar.ics'],
  [planner, "router.post('/plans/:id/calendar/sync'", 'POST /api/study/plans/:id/calendar/sync'],
  [planner, "router.get('/calendar/status'", 'GET /api/study/calendar/status'],
  [planner, "router.get('/calendar/connect'", 'GET /api/study/calendar/connect'],
  [planner, "router.get('/calendar/callback'", 'GET /api/study/calendar/callback'],
  [planner, "router.delete('/calendar/connection'", 'DELETE /api/study/calendar/connection'],
];
for (const [source, route, label] of routeChecks) {
  assert.ok(source.includes(route), `implementation contains ${route}`);
  assert.ok(api.includes(label), `API.md documents ${label}`);
}
for (const term of ['/api/study/mindmaps', '/api/study/reviews', '/api/study/plans', '/api/study/calendar/connect', '/api/study/plans/:id/calendar/sync']) {
  assert.ok(readme.includes(term), `README overview includes ${term}`);
}
assert.ok(readme.includes('API.md'), 'README links to the detailed API reference');
assert.ok(api.includes('10-minute signed JWT `state`'), 'API reference documents the OAuth state lifetime');
console.log('NexOS 5.1.0 Study Studio API documentation checks passed.');
