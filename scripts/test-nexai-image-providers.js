#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const root = path.join(__dirname, '..');
const providers = require(path.join(root, 'lib', 'server', 'nexai-providers.js'));

const SAMPLE_JPEG_B64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9, 0x00, 0x00,
  0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
]).toString('base64');

const SAMPLE_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
]);

function makeQuery(result) {
  return {
    sort() { return this; },
    limit() { return this; },
    skip() { return this; },
    select() { return this; },
    lean: async () => result,
  };
}

async function runUnitTests() {
  providers.clearCooldowns();

  // 1) Multi-model chain resolution & deduplication
  assert.deepEqual(
    providers.parseModelList(' gemini-3.1-flash-lite, gemini-4-hydrogen\ngemini-3.6-flash , gemini-4-hydrogen , gemma-4-26b-a4b-it '),
    ['gemini-3.1-flash-lite', 'gemini-4-hydrogen', 'gemini-3.6-flash', 'gemma-4-26b-a4b-it']
  );

  const chain = providers.resolveModelChain({
    primary: 'gemini-3.5-flash-lite',
    fallbacks: 'gemini-3.1-flash-lite, gemini-4-hydrogen, gemini-3.5-flash-lite',
    fallback: 'gemini-3.6-flash,gemma-4-26b-a4b-it',
  });
  assert.deepEqual(chain, [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-4-hydrogen',
    'gemini-3.6-flash',
    'gemma-4-26b-a4b-it',
  ]);

  assert.deepEqual(
    providers.resolveModelChain({ primary: '', fallbacks: '', fallback: '' }),
    ['gemini-3.5-flash-lite']
  );

  // Built-in default fallbacks & opt-out
  const autoChain = providers.resolveModelChain({
    primary: 'gemini-3.5-flash-lite',
    fallbacks: '',
    fallback: 'gemini-3.1-flash-lite',
    useDefaultFallbacks: true,
  });
  assert.ok(
    autoChain.includes('gemini-4-hydrogen') && autoChain.includes('gemma-4-31b-it') && autoChain.includes('gemini-2.5-flash'),
    'Default fallback chain populates remaining free-tier models when GEMINI_FALLBACK_MODELS is unset'
  );
  assert.deepEqual(
    providers.resolveModelChain({ primary: 'gemini-3.5-flash-lite', fallbacks: 'none', fallback: 'gemini-3.1-flash-lite', useDefaultFallbacks: true }),
    ['gemini-3.5-flash-lite'],
    'GEMINI_FALLBACK_MODELS=none disables fallback cleanly'
  );

  // 2) Cooldown circuit breaker & expiry
  const t0 = 1_700_000_000_000;
  providers.markModelFailure('gemini-3.5-flash-lite', 429, { retryAfter: '30', now: t0 });
  assert.equal(providers.isModelCoolingDown('gemini-3.5-flash-lite', t0 + 10_000), true);
  assert.deepEqual(
    providers.getOrderedModels(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'], t0 + 10_000),
    ['gemini-3.1-flash-lite', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']
  );

  // When all models are cooling down, order by soonest expiry so none are skipped silently
  providers.markModelFailure('gemini-3.1-flash-lite', 429, { retryAfter: '12', now: t0 });
  providers.markModelFailure('gemini-4-hydrogen', 429, { retryAfter: '60', now: t0 });
  assert.deepEqual(
    providers.getOrderedModels(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'], t0 + 1_000),
    ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen']
  );

  // Recovery after expiry or markModelSuccess
  assert.equal(providers.isModelCoolingDown('gemini-3.1-flash-lite', t0 + 15_000), false);
  providers.markModelSuccess('gemini-3.5-flash-lite');
  assert.equal(providers.isModelCoolingDown('gemini-3.5-flash-lite', t0 + 10_000), false);
  providers.clearCooldowns();

  // 3) Gemini 4 & Gemma payload normalization
  const g4Body = providers.buildGeminiRequestBody('gemini-4-hydrogen', {
    system: 'Sys context',
    identity: 'NexAI identity',
    contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
    generationConfig: { temperature: 0.4, thinkingConfig: { thinkingBudget: 1024 } },
  });
  assert.equal(g4Body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  assert.equal('thinkingBudget' in g4Body.generationConfig.thinkingConfig, false, 'Gemini 4 must strip legacy thinkingBudget');
  assert.ok(g4Body.systemInstruction.parts[0].text.includes('Sys context'));

  const gemmaBody = providers.buildGeminiRequestBody('gemma-4-26b-a4b-it', {
    system: 'Sys context',
    identity: 'NexAI identity',
    contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
    generationConfig: { temperature: 0.4, thinkingConfig: { thinkingLevel: 'LOW' } },
  });
  assert.equal('thinkingConfig' in gemmaBody.generationConfig, false, 'Gemma must not receive thinkingConfig');

  // 4) Cloudflare Workers AI image client unit tests
  await assert.rejects(
    () => providers.generateCloudflareImage({ prompt: 'a mountain cabin', env: {} }),
    (err) => err.status === 503 && err.code === 'IMAGE_NOT_CONFIGURED'
  );
  await assert.rejects(
    () => providers.generateCloudflareImage({ prompt: '   ', env: { CF_ACCOUNT_ID: 'acc', CF_API_TOKEN: 'tok' } }),
    (err) => err.status === 400 && err.code === 'BAD_PROMPT'
  );
  await assert.rejects(
    () => providers.generateCloudflareImage({ prompt: 'x'.repeat(2049), env: { CF_ACCOUNT_ID: 'acc', CF_API_TOKEN: 'tok' } }),
    (err) => err.status === 413 && err.code === 'PROMPT_TOO_LONG'
  );
  await assert.rejects(
    () => providers.generateCloudflareImage({ prompt: 'sunset', steps: 9, env: { CF_ACCOUNT_ID: 'acc', CF_API_TOKEN: 'tok' } }),
    (err) => err.status === 400 && err.code === 'BAD_STEPS'
  );

  let cfCaptured = null;
  const jsonImg = await providers.generateCloudflareImage({
    prompt: 'minimalist desk at sunrise',
    steps: 4,
    seed: 77,
    env: { CF_ACCOUNT_ID: 'acct_123', CF_API_TOKEN: 'secret_cf_token_xyz' },
    fetchImpl: async (url, init) => {
      cfCaptured = { url, init, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ success: true, result: { image: SAMPLE_JPEG_B64 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  assert.equal(cfCaptured.url, 'https://api.cloudflare.com/client/v4/accounts/acct_123/ai/run/@cf/black-forest-labs/flux-1-schnell');
  assert.equal(cfCaptured.init.headers.Authorization, 'Bearer secret_cf_token_xyz');
  assert.deepEqual(cfCaptured.body, { prompt: 'minimalist desk at sunrise', steps: 4, seed: 77 });
  assert.equal('width' in cfCaptured.body, false, 'flux-1-schnell payload must omit width');
  assert.equal('height' in cfCaptured.body, false, 'flux-1-schnell payload must omit height');
  assert.equal(jsonImg.mimeType, 'image/jpeg');
  assert.ok(jsonImg.dataUrl.startsWith('data:image/jpeg;base64,'));

  const pngImg = await providers.generateCloudflareImage({
    prompt: 'ocean geometry',
    env: { CF_ACCOUNT_ID: 'acct_123', CF_API_TOKEN: 'secret_cf_token_xyz' },
    fetchImpl: async () => new Response(SAMPLE_PNG_BYTES, { status: 200, headers: { 'Content-Type': 'image/png' } }),
  });
  assert.equal(pngImg.mimeType, 'image/png');
  assert.ok(pngImg.dataUrl.startsWith('data:image/png;base64,'));

  await assert.rejects(
    () => providers.generateCloudflareImage({
      prompt: 'ocean geometry',
      env: { CF_ACCOUNT_ID: 'acct_123', CF_API_TOKEN: 'secret_cf_token_xyz' },
      fetchImpl: async () => new Response(JSON.stringify({ success: false, errors: [{ message: 'Quota exceeded for secret_cf_token_xyz' }] }), { status: 429 }),
    }),
    (err) => err.status === 429 && err.code === 'IMAGE_RATE_LIMIT' && !err.message.includes('secret_cf_token_xyz')
  );
}

async function runServerIntegrationTests() {
  providers.clearCooldowns();
  const app = require(path.join(root, 'server.js'));
  const UserModel = mongoose.model('User');
  const UserStateModel = mongoose.model('UserState');
  const ChatModel = mongoose.model('Chat');
  const ReviewModel = mongoose.model('StudyReview');
  const PlanModel = mongoose.model('StudyExamPlan');
  const DocModel = mongoose.model('StudyDocument');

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
    connState: mongoose.connection.readyState,
    fetch: global.fetch,
    jwtSecret: process.env.JWT_SECRET,
    geminiKey: process.env.GEMINI_API_KEY,
    geminiModel: process.env.GEMINI_MODEL,
    geminiFallbacks: process.env.GEMINI_FALLBACK_MODELS,
    cfAccount: process.env.CF_ACCOUNT_ID,
    cfToken: process.env.CF_API_TOKEN,
  };

  const realFetch = orig.fetch;
  const userId = new mongoose.Types.ObjectId().toString();
  const savedChats = new Map();
  const updateCalls = [];
  const geminiRequests = [];
  const cfRequests = [];

  try {
    process.env.JWT_SECRET = 'test_secret_nexai_providers_514';
    process.env.GEMINI_API_KEY = 'test_gemini_key_514';
    process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.1-flash-lite,gemini-4-hydrogen,gemini-3.6-flash';
    delete process.env.CF_ACCOUNT_ID;
    delete process.env.CF_API_TOKEN;

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    UserModel.findById = (id) => makeQuery(String(id) === userId ? { _id: userId, name: 'Test Creator', email: 'test@nexos.local', picture: '' } : null);
    UserStateModel.findOne = () => makeQuery(null);
    ReviewModel.find = () => makeQuery([]);
    PlanModel.find = () => makeQuery([]);
    DocModel.find = () => makeQuery([]);
    ChatModel.find = () => makeQuery([]);
    ChatModel.findOne = (q) => makeQuery(savedChats.get(String(q._id)) || null);
    ChatModel.prototype.save = async function saveMock() {
      if (!this._id) this._id = new mongoose.Types.ObjectId();
      this.updatedAt = new Date();
      savedChats.set(String(this._id), {
        _id: this._id,
        userId: this.userId,
        title: this.title,
        updatedAt: this.updatedAt,
        messages: [...(this.messages || [])],
      });
      return this;
    };
    ChatModel.updateOne = async (filter, update) => {
      updateCalls.push({ filter, update });
      const rec = savedChats.get(String(filter._id));
      if (rec && update?.$push?.messages?.$each) {
        rec.messages.push(...update.$push.messages.$each);
        rec.updatedAt = update.$set?.updatedAt || new Date();
      }
      return { acknowledged: true, modifiedCount: 1 };
    };

    const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '1h' });

    global.fetch = async (url, init) => {
      const target = String(url);
      if (target.startsWith('https://generativelanguage.googleapis.com/')) {
        const mMatch = /\/models\/([^:]+):/.exec(target);
        const model = mMatch ? mMatch[1] : 'unknown';
        const body = JSON.parse(init.body || '{}');
        geminiRequests.push({ model, target, body });
        if (model === 'gemini-3.5-flash-lite') {
          return new Response(JSON.stringify({ error: { message: '429 rate limited' } }), { status: 429, headers: { 'Retry-After': '45' } });
        }
        if (model === 'gemini-3.1-flash-lite') {
          return new Response(JSON.stringify({ error: { message: 'Model not available' } }), { status: 404 });
        }
        if (target.includes('streamGenerateContent')) {
          const sse = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: `Stream ok from ${model}` }] }, finishReason: 'STOP' }] })}\n\n`;
          return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: `Answer from ${model}` }] }, finishReason: 'STOP' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (target.startsWith('https://api.cloudflare.com/')) {
        cfRequests.push({ target, body: JSON.parse(init.body || '{}') });
        return new Response(JSON.stringify({ success: true, result: { image: SAMPLE_JPEG_B64 } }), {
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
      // Unauthenticated POST /api/image rejected with 401
      const unauthImg = await realFetch(`${base}/api/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'a sunset' }),
      });
      assert.equal(unauthImg.status, 401);

      // Bootstrap reports imageConfigured: false initially
      const boot0 = await (await realFetch(`${base}/api/bootstrap`, { headers: { Cookie: `token=${token}` } })).json();
      assert.equal(boot0.imageConfigured, false);
      assert.equal(boot0.aiConfigured, true);

      // 503 when Cloudflare keys are not configured
      const uncfgImg = await realFetch(`${base}/api/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: 'calm library' }),
      });
      assert.equal(uncfgImg.status, 503);

      // Multi-model immediate 429 failover + Gemini 4 thinkingLevel + 429 cooldown skip on 2nd request
      const comp1 = await realFetch(`${base}/api/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: 'Give me one productivity tip' }),
      });
      assert.equal(comp1.status, 200);
      const comp1Body = await comp1.json();
      assert.equal(comp1Body.text, 'Answer from gemini-4-hydrogen');
      assert.deepEqual(geminiRequests.map((r) => r.model), [
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-4-hydrogen',
      ], '429 and 404 fail over immediately (1 attempt each, no duplicate retries)');
      assert.equal(geminiRequests[2].body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
      assert.equal('thinkingBudget' in geminiRequests[2].body.generationConfig.thinkingConfig, false);

      // Second request skips cooling models completely and goes straight to gemini-4-hydrogen (SSE chat)
      geminiRequests.length = 0;
      const chatRes = await realFetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ message: 'Summarize Pomodoro technique', stream: true }),
      });
      assert.equal(chatRes.status, 200);
      const sseText = await chatRes.text();
      assert.ok(sseText.includes('Stream ok from gemini-4-hydrogen'));
      assert.deepEqual(geminiRequests.map((r) => r.model), ['gemini-4-hydrogen'], 'Cooling models must be skipped immediately on subsequent turns');

      // Enable Cloudflare keys -> bootstrap reports imageConfigured: true & /api/image generates + stores lightweight marker only
      process.env.CF_ACCOUNT_ID = 'cf_acct_test';
      process.env.CF_API_TOKEN = 'cf_token_test';
      const boot1 = await (await realFetch(`${base}/api/bootstrap`, { headers: { Cookie: `token=${token}` } })).json();
      assert.equal(boot1.imageConfigured, true);

      const badPromptRes = await realFetch(`${base}/api/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: '   ' }),
      });
      assert.equal(badPromptRes.status, 400);

      const badChatRes = await realFetch(`${base}/api/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: 'minimal desk', chatId: 'not-a-hex-id' }),
      });
      assert.equal(badChatRes.status, 400);

      const okImgRes = await realFetch(`${base}/api/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: 'serene Japanese bamboo desk' }),
      });
      assert.equal(okImgRes.status, 200);
      const okImgBody = await okImgRes.json();
      assert.equal(okImgBody.ok, true);
      assert.ok(okImgBody.dataUrl.startsWith('data:image/jpeg;base64,'));
      assert.ok(okImgBody.chatId);
      assert.deepEqual(cfRequests[0].body, { prompt: 'serene Japanese bamboo desk', steps: 4 });

      const persistedChat = savedChats.get(String(okImgBody.chatId));
      assert.ok(persistedChat && persistedChat.messages.length === 2);
      assert.equal(persistedChat.messages[0].content, '/image serene Japanese bamboo desk');
      assert.ok(persistedChat.messages[1].content.includes('Generated image for: "serene Japanese bamboo desk"'));
      assert.equal(JSON.stringify(persistedChat).includes('data:image/'), false, 'Base64 image data must never be persisted to MongoDB Chat');

      // Regenerate inside existing chatId persists via updateOne
      const okImg2 = await realFetch(`${base}/api/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `token=${token}` },
        body: JSON.stringify({ prompt: 'sunset study', chatId: String(okImgBody.chatId) }),
      });
      assert.equal(okImg2.status, 200);
      assert.equal(updateCalls.length, 1);
      assert.equal(persistedChat.messages.length, 4);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  } finally {
    providers.clearCooldowns();
    UserModel.findById = orig.UserFindById;
    UserStateModel.findOne = orig.StateFindOne;
    ChatModel.findOne = orig.ChatFindOne;
    ChatModel.find = orig.ChatFind;
    ChatModel.updateOne = orig.ChatUpdateOne;
    ChatModel.prototype.save = orig.ChatSave;
    ReviewModel.find = orig.ReviewFind;
    PlanModel.find = orig.PlanFind;
    DocModel.find = orig.DocFind;
    Object.defineProperty(mongoose.connection, 'readyState', { value: orig.connState, configurable: true });
    global.fetch = orig.fetch;
    for (const [key, val] of [
      ['JWT_SECRET', orig.jwtSecret],
      ['GEMINI_API_KEY', orig.geminiKey],
      ['GEMINI_MODEL', orig.geminiModel],
      ['GEMINI_FALLBACK_MODELS', orig.geminiFallbacks],
      ['CF_ACCOUNT_ID', orig.cfAccount],
      ['CF_API_TOKEN', orig.cfToken],
    ]) {
      if (val === undefined) delete process.env[key]; else process.env[key] = val;
    }
  }
}

function runFrontendContractTests() {
  const indexHtml = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  const entHtml = fs.readFileSync(path.join(root, 'public', 'enterprise.html'), 'utf8');
  const envExample = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  const renderEnvExample = fs.readFileSync(path.join(root, 'deploy', 'render.env.example'), 'utf8');
  const apiDoc = fs.readFileSync(path.join(root, 'mds', 'API.md'), 'utf8');
  const archDoc = fs.readFileSync(path.join(root, 'mds', 'ARCHITECTURE.md'), 'utf8');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

  // HTML + JS syntax & UI hooks
  assert.equal(pkgJson.version, '5.4.0');
  assert.ok(indexHtml.includes('id="chat-image-mode-btn"'), 'Classic UI includes image generation toggle button');
  assert.ok(entHtml.includes('id="ai-image-mode-btn"'), 'Enterprise full view includes image generation toggle button');
  assert.ok(entHtml.includes('id="floating-image-mode-btn"'), 'Enterprise copilot drawer includes image generation toggle button');
  assert.ok(envExample.includes('GEMINI_FALLBACK_MODELS') && envExample.includes('CF_ACCOUNT_ID') && envExample.includes('CF_API_TOKEN'));
  assert.ok(renderEnvExample.includes('GEMINI_FALLBACK_MODELS') && renderEnvExample.includes('gemma-4-31b-it'));
  assert.ok(apiDoc.includes('POST /api/image') && apiDoc.includes('GEMINI_FALLBACK_MODELS') && apiDoc.includes('5.4.0'));
  assert.ok(archDoc.includes('Cloudflare Workers AI') && archDoc.includes('lib/server/nexai-providers.js') && archDoc.includes('5.4.0'));

  // Parse inline Enterprise script and Classic app.js cleanly
  new vm.Script(appJs, { filename: 'public/app.js' });
  const scriptMatches = [...entHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scriptMatches.length > 0);
  scriptMatches.forEach((m, idx) => new vm.Script(m[1], { filename: `enterprise-inline-${idx}.js` }));

  // Isolate prompt classifier & URL sanitizer from app.js
  const startFn = appJs.indexOf('function parseImageRequestPrompt(');
  const endFn = appJs.indexOf('function toggleClassicImageMode(');
  assert.ok(startFn > 0 && endFn > startFn);
  const helperCtx = {};
  vm.createContext(helperCtx);
  vm.runInContext(appJs.slice(startFn, endFn) + '\nthis.parse = parseImageRequestPrompt; this.marker = extractSavedImagePromptMarker; this.safeUrl = isSafeGeneratedImageUrl;', helperCtx);

  assert.equal(helperCtx.parse('/image mountain lake', false).prompt, 'mountain lake');
  assert.equal(helperCtx.parse('/imagine cozy study desk', false).prompt, 'cozy study desk');
  assert.equal(helperCtx.parse('/image   ', false).emptySlash, true);
  assert.equal(helperCtx.parse('/help', true).isImage, false);
  assert.equal(helperCtx.parse('sunset over Kyoto temples', true).prompt, 'sunset over Kyoto temples');
  assert.equal(helperCtx.parse('generate an image of a solar station', false).prompt, 'a solar station');
  assert.equal(helperCtx.parse('create an image slider in CSS', false).isImage, false);
  assert.equal(helperCtx.parse('what is on my task list today?', false).isImage, false);
  assert.equal(helperCtx.marker('Generated image for: "bamboo desk"\n\n*(Generated with NexAI)*'), 'bamboo desk');
  assert.equal(helperCtx.safeUrl(`data:image/jpeg;base64,${SAMPLE_JPEG_B64}`), true);
  assert.equal(helperCtx.safeUrl('javascript:alert(1)'), false);
  assert.equal(helperCtx.safeUrl('data:text/html;base64,PHNjcmlwdD4='), false);
}

(async () => {
  await runUnitTests();
  await runServerIntegrationTests();
  runFrontendContractTests();
  console.log('NexOS multi-model Gemini fallback & Cloudflare image generation tests passed.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
