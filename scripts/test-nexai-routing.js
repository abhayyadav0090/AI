#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const root = path.join(__dirname, '..');
const providers = require(path.join(root, 'lib', 'server', 'nexai-providers.js'));

function makeQuery(result) {
  return {
    sort() { return this; },
    limit() { return this; },
    skip() { return this; },
    select() { return this; },
    lean: async () => result,
  };
}

function runUnitTests() {
  providers.clearCooldowns();
  providers.resetProviderMetrics();
  delete process.env.GEMINI_4_THINKING_LEVEL;

  // 1) Task classification across all 11+ categories
  assert.equal(providers.classifyTask({ endpoint: 'insights' }).profile, 'fast_lite');
  assert.equal(providers.classifyTask({ task: 'study_keywords' }).profile, 'fast_lite');
  assert.equal(providers.classifyTask({ task: 'summary' }).profile, 'fast_lite');
  assert.equal(providers.classifyTask({ task: 'task_breakdown' }).profile, 'fast_lite');
  assert.equal(providers.classifyTask({ endpoint: 'chat', message: 'Help me plan my afternoon' }).profile, 'balanced_chat');
  assert.equal(providers.classifyTask({ endpoint: 'chat', message: 'Debug this JS function:\n```js\nconst x = 1;\n```' }).profile, 'reasoning_capable');
  assert.equal(providers.classifyTask({ endpoint: 'chat', message: 'What did we decide?', isRecall: true }).profile, 'reasoning_capable');
  assert.equal(providers.classifyTask({ endpoint: 'chat', message: 'Analyze this PDF', hasAttachments: true }).profile, 'reasoning_capable');
  assert.equal(providers.classifyTask({ task: 'action_mode' }).profile, 'structured_json');
  assert.equal(providers.classifyTask({ task: 'day_derailed' }).profile, 'structured_json');
  assert.equal(providers.classifyTask({ task: 'plan_day' }).profile, 'structured_json');
  assert.equal(providers.classifyTask({ task: 'study_quiz' }).profile, 'structured_json');
  assert.equal(providers.classifyTask({ task: 'study_cards' }).profile, 'structured_json');
  assert.equal(providers.classifyTask({ task: 'study_mindmap' }).profile, 'structured_json');
  assert.equal(providers.classifyTask({ task: 'study_ask' }).profile, 'reasoning_capable');
  assert.equal(providers.classifyTask({ endpoint: 'image' }).profile, 'image_gen');

  // 2) Route selection: fast_lite vs reasoning_capable vs structured_json vs attachments
  const fastRoute = providers.selectRouteForTask({
    task: 'insights',
    primary: 'gemini-3.5-flash-lite',
    fallbacks: 'gemini-3.1-flash-lite,gemini-4-hydrogen,gemini-3.6-flash,gemma-4-26b-a4b-it',
  });
  assert.equal(fastRoute.models[0], 'gemini-3.5-flash-lite');
  assert.equal(fastRoute.generationConfig.maxOutputTokens, 350);
  assert.equal(fastRoute.defaultThinkingLevel, 'MINIMAL');

  const reasoningRoute = providers.selectRouteForTask({
    endpoint: 'chat',
    message: 'Explain this TypeError in async function fetchData()',
    primary: 'gemini-3.5-flash-lite',
    fallbacks: 'gemini-3.1-flash-lite,gemini-4-hydrogen,gemini-3.6-flash,gemma-4-31b-it',
  });
  assert.equal(reasoningRoute.profile, 'reasoning_capable');
  assert.equal(reasoningRoute.models[0], 'gemini-3.6-flash', 'Coding/reasoning tasks route to strongest reasoning model first');
  assert.equal(reasoningRoute.models[1], 'gemini-4-hydrogen');
  assert.equal(reasoningRoute.generationConfig.maxOutputTokens, 4096);

  // Structured JSON and binary attachments exclude Gemma when Gemini models are available
  const jsonRoute = providers.selectRouteForTask({
    task: 'action_mode',
    primary: 'gemini-3.5-flash-lite',
    fallbacks: 'gemma-4-31b-it,gemini-3.6-flash,gemma-4-26b-a4b-it',
  });
  assert.equal(jsonRoute.models.some((m) => m.startsWith('gemma-')), false, 'structured_json excludes Gemma when Gemini is available');

  const attachRoute = providers.selectRouteForTask({
    endpoint: 'chat',
    message: 'Summarize this image',
    hasAttachments: true,
    primary: 'gemini-3.5-flash-lite',
    fallbacks: 'gemma-4-31b-it,gemini-3.6-flash',
  });
  assert.equal(attachRoute.models.some((m) => m.startsWith('gemma-')), false, 'attachments exclude Gemma when Gemini is available');

  // If only Gemma is configured, fallback preserves it rather than returning empty
  const gemmaOnlyRoute = providers.selectRouteForTask({
    task: 'action_mode',
    primary: 'gemma-4-31b-it',
    fallbacks: 'none',
  });
  assert.deepEqual(gemmaOnlyRoute.models, ['gemma-4-31b-it']);

  // 3) Thinking level normalization respects task default unless GEMINI_4_THINKING_LEVEL overrides
  const g4Min = providers.buildGeminiRequestBody('gemini-4-hydrogen', {
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
    generationConfig: fastRoute.generationConfig,
    defaultThinkingLevel: fastRoute.defaultThinkingLevel,
  });
  assert.equal(g4Min.generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.equal(g4Min.generationConfig.maxOutputTokens, 350);

  process.env.GEMINI_4_THINKING_LEVEL = 'MEDIUM';
  const g4Override = providers.buildGeminiRequestBody('gemini-4-hydrogen', {
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
    generationConfig: fastRoute.generationConfig,
    defaultThinkingLevel: fastRoute.defaultThinkingLevel,
  });
  assert.equal(g4Override.generationConfig.thinkingConfig.thinkingLevel, 'MEDIUM');
  delete process.env.GEMINI_4_THINKING_LEVEL;

  // 4) Metrics tracking
  providers.recordModelCall({ model: 'gemini-3.5-flash-lite', route: 'fast_lite', ok: false, status: 429, latencyMs: 120, isFallback: false });
  providers.recordModelCall({ model: 'gemini-3.1-flash-lite', route: 'fast_lite', ok: true, status: 200, latencyMs: 240, isFallback: true });
  const metrics = providers.getProviderMetrics();
  assert.equal(metrics.models['gemini-3.5-flash-lite'].failures, 1);
  assert.equal(metrics.models['gemini-3.1-flash-lite'].successes, 1);
  assert.equal(metrics.models['gemini-3.1-flash-lite'].fallbacks, 1);
  assert.equal(metrics.routes.fast_lite.calls, 2);
  assert.equal(metrics.routes.fast_lite.fallbacks, 1);
}

async function runIntegrationTests() {
  providers.clearCooldowns();
  providers.resetProviderMetrics();
  const app = require(path.join(root, 'server.js'));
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
    ChatFind: ChatModel.find,
    ChatUpdateOne: ChatModel.updateOne,
    ChatSave: ChatModel.prototype.save,
    ReviewFind: ReviewModel.find,
    PlanFind: PlanModel.find,
    DocFind: DocModel.find,
    PushFindOne: PushPrefModel.findOne,
    connState: mongoose.connection.readyState,
    fetch: global.fetch,
    jwtSecret: process.env.JWT_SECRET,
    geminiKey: process.env.GEMINI_API_KEY,
    geminiModel: process.env.GEMINI_MODEL,
    geminiFallbacks: process.env.GEMINI_FALLBACK_MODELS,
  };

  const realFetch = orig.fetch;
  const userId = new mongoose.Types.ObjectId().toString();
  const longChatId = new mongoose.Types.ObjectId().toString();
  const geminiCalls = [];

  try {
    process.env.JWT_SECRET = 'test_secret_routing_521';
    process.env.GEMINI_API_KEY = 'test_gemini_key_521';
    process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
    process.env.GEMINI_FALLBACK_MODELS = 'gemma-4-31b-it,gemini-3.6-flash,gemini-4-hydrogen';

    // Build a 60-message chat totaling > 70,000 chars to verify recall trimming
    const longMessages = [];
    for (let i = 0; i < 60; i++) {
      longMessages.push({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: `Turn ${i}: ` + 'x'.repeat(1300),
        ts: Date.now() - (60 - i) * 1000,
      });
    }

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    UserModel.findById = (id) => makeQuery(String(id) === userId ? { _id: userId, name: 'Router Tester', email: 'router@nexos.local', picture: '' } : null);
    UserStateModel.findOne = () => makeQuery({ data: { tasks: [{ id: 't1', title: 'Write tests', col: 'todo' }], habits: [], pomodoroLog: [] } });
    ReviewModel.find = () => makeQuery([]);
    PlanModel.find = () => makeQuery([]);
    DocModel.find = () => makeQuery([]);
    PushPrefModel.findOne = () => makeQuery({ timeZone: 'Asia/Kolkata' });
    ChatModel.find = () => makeQuery([]);
    ChatModel.findOne = (q) => makeQuery(String(q._id) === longChatId ? { _id: longChatId, userId, title: 'Long Recall Chat', messages: longMessages } : null);
    ChatModel.updateOne = async () => ({ acknowledged: true, modifiedCount: 1 });
    ChatModel.prototype.save = async function saveMock() { return this; };

    const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '1h' });

    let mode = 'ok';
    global.fetch = async (url, init) => {
      const target = String(url);
      if (target.startsWith('https://generativelanguage.googleapis.com/')) {
        const mMatch = /\/models\/([^:]+):/.exec(target);
        const model = mMatch ? mMatch[1] : 'unknown';
        const body = JSON.parse(init.body || '{}');
        geminiCalls.push({ model, body });
        if (mode === 'all_429') {
          return new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 });
        }
        if (mode === 'timeout_first' && model === 'gemini-3.5-flash-lite') {
          const e = new Error('Timed out');
          e.name = 'TimeoutError';
          throw e;
        }
        if (target.includes('streamGenerateContent')) {
          const sse = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: `Streamed by ${model}` }] }, finishReason: 'STOP' }] })}\n\n`;
          return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        const replyText = body.contents?.[0]?.parts?.[0]?.text?.includes('Action') || body.systemInstruction?.parts?.[0]?.text?.includes('insights')
          ? 'You have 1 active task ("Write tests") and 0 completed tasks today with 0 lifetime completed tasks.'
          : `Answered by ${model}`;
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: replyText }] }, finishReason: 'STOP' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return realFetch(url, init);
    };

    const srv = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${srv.address().port}`;

    try {
      // 1) /api/complete with task: 'summary' uses fast_lite maxOutputTokens (600)
      geminiCalls.length = 0;
      const sumRes = await realFetch(`${base}/api/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: 'Summarize these notes', task: 'summary' }),
      });
      assert.equal(sumRes.status, 200);
      assert.equal(geminiCalls[0].model, 'gemini-3.5-flash-lite');
      assert.equal(geminiCalls[0].body.generationConfig.maxOutputTokens, 600);

      // 2) /api/complete with task: 'action_mode' and timeout on primary fails over to Gemini (skips gemma-4-31b-it!)
      geminiCalls.length = 0;
      mode = 'timeout_first';
      const actRes = await realFetch(`${base}/api/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: 'Create task Review PR', task: 'action_mode' }),
      });
      assert.equal(actRes.status, 200);
      assert.deepEqual(geminiCalls.map((c) => c.model), ['gemini-3.5-flash-lite', 'gemini-3.6-flash'], 'Timeout fails over immediately to next Gemini model, skipping Gemma for structured JSON');
      mode = 'ok';

      // 3) /api/insights with allowCache: true caches for 90s; forceRefresh: true bypasses
      geminiCalls.length = 0;
      const ins1 = await realFetch(`${base}/api/insights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ timeZone: 'Asia/Kolkata', allowCache: true }),
      });
      assert.equal(ins1.status, 200);
      assert.equal(geminiCalls.length, 1);

      const ins2 = await realFetch(`${base}/api/insights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ timeZone: 'Asia/Kolkata', allowCache: true }),
      });
      assert.equal(ins2.status, 200);
      const ins2Json = await ins2.json();
      assert.equal(ins2Json.cached, true);
      assert.equal(geminiCalls.length, 1, 'Second /api/insights with allowCache hits server cache');

      // 4) /api/chat in recall mode routes to reasoning_capable (gemini-3.6-flash) and trims oversized history
      geminiCalls.length = 0;
      const chatRes = await realFetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ chatId: longChatId, message: 'Earlier we talked about Turn 0, remind me', stream: false }),
      });
      assert.equal(chatRes.status, 200);
      assert.equal(geminiCalls[0].model, 'gemini-3.6-flash');
      const sentChars = JSON.stringify(geminiCalls[0].body.contents).length;
      assert.ok(sentChars < 62000, `Recall history bounded within RECALL_HISTORY_CHARS budget (got ${sentChars} chars)`);
      assert.ok(JSON.stringify(geminiCalls[0].body.contents).includes('Turn 59:'), 'Recall preserves latest context turn');

      // 5) All providers failing 429 prevents loops and returns 503 AI_BUSY
      geminiCalls.length = 0;
      providers.clearCooldowns();
      mode = 'all_429';
      const failRes = await realFetch(`${base}/api/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: 'Hello', task: 'action_mode' }),
      });
      assert.equal(failRes.status, 503);
      assert.equal(geminiCalls.length, 4, 'Immediate 1-attempt failover on earlier models + 2 attempts on final fallback without infinite loop');
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  } finally {
    providers.clearCooldowns();
    providers.resetProviderMetrics();
    UserModel.findById = orig.UserFindById;
    UserStateModel.findOne = orig.StateFindOne;
    ChatModel.findOne = orig.ChatFindOne;
    ChatModel.find = orig.ChatFind;
    ChatModel.updateOne = orig.ChatUpdateOne;
    ChatModel.prototype.save = orig.ChatSave;
    ReviewModel.find = orig.ReviewFind;
    PlanModel.find = orig.PlanFind;
    DocModel.find = orig.DocFind;
    PushPrefModel.findOne = orig.PushFindOne;
    Object.defineProperty(mongoose.connection, 'readyState', { value: orig.connState, configurable: true });
    global.fetch = orig.fetch;
    for (const [k, v] of [['JWT_SECRET', orig.jwtSecret], ['GEMINI_API_KEY', orig.geminiKey], ['GEMINI_MODEL', orig.geminiModel], ['GEMINI_FALLBACK_MODELS', orig.geminiFallbacks]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
}

(async () => {
  runUnitTests();
  await runIntegrationTests();
  console.log('NexOS task-based AI model routing, fallback, caching & budget tests passed.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
